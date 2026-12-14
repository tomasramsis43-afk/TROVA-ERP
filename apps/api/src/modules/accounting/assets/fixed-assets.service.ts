import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Decimal, dec, roundMoney } from '@erp/accounting-engine';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { SystemAccountsService } from '../accounts/system-accounts.service';
import { CreateFixedAssetDto, DepreciateAssetDto, DisposeAssetDto } from '../dto/asset.dto';
import { toDate } from '../dto/journal.dto';
import { JournalPostingService } from '../journal/journal-posting.service';

function periodEnd(period: string): Date {
  const [year, month] = period.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0));
}

@Injectable()
export class FixedAssetsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly posting: JournalPostingService,
    private readonly accounts: SystemAccountsService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    return this.prisma.fixedAsset.findMany({ orderBy: { code: 'asc' }, include: { depreciation: { orderBy: { period: 'desc' } } } });
  }

  async get(id: string) {
    return this.load(this.prisma, id);
  }

  /** The same read must work inside an open transaction: the outer client cannot see uncommitted rows. */
  private async load(client: PrismaService | Prisma.TransactionClient, id: string) {
    const asset = await client.fixedAsset.findUnique({
      where: { id },
      include: { depreciation: { orderBy: { period: 'desc' } } },
    });
    if (!asset) throw new NotFoundException('Fixed asset not found');
    return asset;
  }

  async create(dto: CreateFixedAssetDto, actorId: string) {
    const cost = dec(dto.cost);
    const salvage = dec(dto.salvageValue ?? '0');
    if (cost.lte(0)) throw new BadRequestException('Cost must be positive');
    if (salvage.gte(cost)) throw new BadRequestException('Salvage value must be lower than cost');
    if (await this.prisma.fixedAsset.findUnique({ where: { code: dto.code } })) {
      throw new ConflictException('Asset code already exists');
    }

    const defaults = await this.accounts.resolve(['FIXED_ASSETS', 'DEPRECIATION_EXPENSE', 'ACCUMULATED_DEPRECIATION']);
    let paymentAccountId: string | undefined;
    if (dto.financialAccountId) {
      const fa = await this.prisma.financialAccount.findUnique({ where: { id: dto.financialAccountId } });
      if (!fa || !fa.isActive) throw new BadRequestException('Payment account not found or inactive');
      paymentAccountId = fa.glAccountId;
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const asset = await tx.fixedAsset.create({
        data: {
          code: dto.code,
          nameAr: dto.nameAr,
          nameEn: dto.nameEn,
          category: dto.category,
          purchaseDate: toDate(dto.purchaseDate),
          cost: cost.toFixed(2),
          salvageValue: salvage.toFixed(2),
          usefulLifeMonths: dto.usefulLifeMonths,
          assetAccountId: dto.assetAccountId ?? defaults.FIXED_ASSETS,
          depreciationExpenseAccountId: dto.depreciationExpenseAccountId ?? defaults.DEPRECIATION_EXPENSE,
          accumulatedDepreciationAccountId: dto.accumulatedDepreciationAccountId ?? defaults.ACCUMULATED_DEPRECIATION,
          createdById: actorId,
        },
      });

      if (paymentAccountId) {
        const { entry } = await this.posting.post(
          {
            entryDate: toDate(dto.purchaseDate),
            description: `Acquisition - ${asset.code}`,
            source: 'FIXED_ASSET',
            sourceId: asset.id,
            idempotencyKey: `asset-acquisition:${dto.idempotencyKey}`,
            createdById: actorId,
            lines: [
              { accountId: asset.assetAccountId, debit: cost, credit: new Decimal(0) },
              { accountId: paymentAccountId, debit: new Decimal(0), credit: cost },
            ],
          },
          tx,
        );
        await tx.fixedAsset.update({ where: { id: asset.id }, data: { acquisitionEntryId: entry.id } });
        return this.load(tx, asset.id);
      }
      return this.load(tx, asset.id);
    });
    await this.audit.record({ userId: actorId, action: 'CREATE_ASSET', entity: 'FixedAsset', entityId: result.id, newData: { code: result.code, cost: result.cost.toString() } });
    return result;
  }

  /** Straight-line monthly depreciation, adjusted in the final month; one entry per asset per period. */
  async depreciate(id: string, dto: DepreciateAssetDto, actorId: string) {
    // Every read that decides the amount must happen inside the same transaction,
    // otherwise concurrent periods can overwrite each other's accumulated depreciation.
    const result = await this.prisma.$transaction(async (tx) => {
      const initial = await tx.fixedAsset.findUnique({ where: { id } });
      if (!initial) throw new NotFoundException('Fixed asset not found');
      // All depreciation periods and disposal share this lock. Reading before it
      // would let two different months calculate from the same accumulated total.
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "FixedAsset"
        WHERE "id" = ${id} AND "organizationId" = ${initial.organizationId}
        FOR UPDATE`;
      if (!locked.length) throw new NotFoundException('Fixed asset not found');
      const asset = await tx.fixedAsset.findUnique({ where: { id } });
      if (!asset) throw new NotFoundException('Fixed asset not found');
      if (asset.status !== 'ACTIVE') throw new BadRequestException('Asset is disposed');
      if (periodEnd(dto.period) < asset.purchaseDate) {
        throw new BadRequestException('Depreciation period cannot precede the purchase date');
      }
      if (await tx.assetDepreciation.findUnique({ where: { assetId_period: { assetId: id, period: dto.period } } })) {
        throw new ConflictException('Depreciation already posted for this period');
      }

      const depreciable = dec(asset.cost.toString()).minus(asset.salvageValue.toString());
      const monthly = depreciable.div(asset.usefulLifeMonths);
      const remaining = depreciable.minus(asset.accumulatedDepreciation.toString());
      if (remaining.lte(0)) throw new BadRequestException('Asset is fully depreciated');
      const amount = roundMoney(Decimal.min(monthly, remaining));
      if (amount.lte(0)) throw new BadRequestException('Nothing to depreciate');

      const { entry } = await this.posting.post(
        {
          entryDate: periodEnd(dto.period),
          description: `Depreciation ${dto.period} - ${asset.code}`,
          source: 'ASSET_DEPRECIATION',
          sourceId: asset.id,
          idempotencyKey: `asset-depreciation:${id}:${dto.period}`,
          createdById: actorId,
          lines: [
            { accountId: asset.depreciationExpenseAccountId, debit: amount, credit: new Decimal(0) },
            { accountId: asset.accumulatedDepreciationAccountId, debit: new Decimal(0), credit: amount },
          ],
        },
        tx,
      );
      const record = await tx.assetDepreciation.create({
        data: { assetId: id, period: dto.period, amount: amount.toFixed(2), journalEntryId: entry.id },
      });
      const updated = await tx.fixedAsset.update({
        where: { id },
        data: { accumulatedDepreciation: dec(asset.accumulatedDepreciation.toString()).plus(amount).toFixed(2) },
      });
      return { record, asset: updated, amount };
    });
    await this.audit.record({ userId: actorId, action: 'DEPRECIATE_ASSET', entity: 'FixedAsset', entityId: id, newData: { period: dto.period, amount: result.amount.toFixed(2) } });
    return result;
  }

  async dispose(id: string, dto: DisposeAssetDto, actorId: string) {
    const disposalDate = toDate(dto.disposalDate);
    const proceeds = dec(dto.proceeds);
    if (proceeds.lt(0)) throw new BadRequestException('Disposal proceeds cannot be negative');
    if (dto.disposalType === 'SALE' && (proceeds.lte(0) || !dto.financialAccountId)) {
      throw new BadRequestException('A sale requires positive proceeds and a receiving cash/bank account');
    }
    if (dto.disposalType === 'SCRAP' && (!proceeds.isZero() || dto.financialAccountId)) {
      throw new BadRequestException('Scrapping must have zero proceeds and no receiving cash/bank account');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const initial = await tx.fixedAsset.findUnique({ where: { id } });
      if (!initial) throw new NotFoundException('Fixed asset not found');
      // Match the depreciation lock so disposal cannot race a period posting.
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "FixedAsset"
        WHERE "id" = ${id} AND "organizationId" = ${initial.organizationId}
        FOR UPDATE`;
      if (!locked.length) throw new NotFoundException('Fixed asset not found');
      const asset = await tx.fixedAsset.findUnique({ where: { id } });
      if (!asset) throw new NotFoundException('Fixed asset not found');
      if (asset.status === 'DISPOSED') {
        const sameRequest = asset.disposalEntryId &&
          asset.disposalType === dto.disposalType &&
          asset.disposalDate?.getTime() === disposalDate.getTime() &&
          dec(asset.disposalProceeds.toString()).eq(proceeds);
        if (sameRequest) {
          return {
            asset,
            entry: null,
            carryingAmount: dec(asset.cost.toString()).minus(asset.accumulatedDepreciation.toString()),
            difference: proceeds.minus(dec(asset.cost.toString()).minus(asset.accumulatedDepreciation.toString())),
            created: false,
          };
        }
        throw new ConflictException('Asset is already disposed');
      }
      if (asset.status !== 'ACTIVE') throw new ConflictException('Asset cannot be disposed in its current status');
      if (disposalDate < asset.purchaseDate) throw new BadRequestException('Disposal date cannot precede the purchase date');

      const lastDepreciation = await tx.assetDepreciation.findFirst({
        where: { assetId: id },
        orderBy: { period: 'desc' },
        select: { period: true },
      });
      if (lastDepreciation && periodEnd(lastDepreciation.period) > disposalDate) {
        throw new BadRequestException('Disposal date precedes an already-posted depreciation period');
      }

      let proceedsAccountId: string | undefined;
      if (dto.disposalType === 'SALE') {
        const financialAccount = await tx.financialAccount.findUnique({
          where: { id: dto.financialAccountId! },
          select: { glAccountId: true, isActive: true },
        });
        if (!financialAccount?.isActive) throw new BadRequestException('Receiving cash/bank account not found or inactive');
        proceedsAccountId = financialAccount.glAccountId;
      }

      const cost = dec(asset.cost.toString());
      const accumulated = dec(asset.accumulatedDepreciation.toString());
      const depreciableCost = cost.minus(asset.salvageValue.toString());
      if (accumulated.lt(0) || accumulated.gt(depreciableCost)) {
        throw new BadRequestException('Asset accumulated depreciation exceeds its depreciable cost');
      }
      const carryingAmount = cost.minus(accumulated);
      const difference = proceeds.minus(carryingAmount);

      if (difference.gt(0)) {
        if (!dto.gainAccountId) throw new BadRequestException('Select a revenue account for the disposal gain');
        const gainAccount = await tx.account.findUnique({
          where: { id: dto.gainAccountId },
          select: { type: true, isActive: true, isPostable: true },
        });
        if (!gainAccount?.isActive || !gainAccount.isPostable || gainAccount.type !== 'REVENUE') {
          throw new BadRequestException('Gain account must be an active, postable revenue account');
        }
      } else if (difference.lt(0)) {
        if (!dto.lossAccountId) throw new BadRequestException('Select an expense account for the disposal loss');
        const lossAccount = await tx.account.findUnique({
          where: { id: dto.lossAccountId },
          select: { type: true, isActive: true, isPostable: true },
        });
        if (!lossAccount?.isActive || !lossAccount.isPostable || lossAccount.type !== 'EXPENSE') {
          throw new BadRequestException('Loss account must be an active, postable expense account');
        }
      }
      const lines: Array<{ accountId: string; debit: Decimal; credit: Decimal }> = [];
      if (accumulated.gt(0)) lines.push({ accountId: asset.accumulatedDepreciationAccountId, debit: accumulated, credit: new Decimal(0) });
      if (proceeds.gt(0)) lines.push({ accountId: proceedsAccountId!, debit: proceeds, credit: new Decimal(0) });
      if (difference.lt(0)) lines.push({ accountId: dto.lossAccountId!, debit: difference.abs(), credit: new Decimal(0) });
      lines.push({ accountId: asset.assetAccountId, debit: new Decimal(0), credit: cost });
      if (difference.gt(0)) lines.push({ accountId: dto.gainAccountId!, debit: new Decimal(0), credit: difference });

      const { entry, created } = await this.posting.post({
        entryDate: disposalDate,
        description: `Asset disposal - ${asset.code} (${dto.disposalType})`,
        source: 'FIXED_ASSET_DISPOSAL',
        sourceId: asset.id,
        idempotencyKey: `asset-disposal:${asset.id}:${dto.idempotencyKey}`,
        createdById: actorId,
        lines,
      }, tx);
      // An active asset must never be re-disposed using an idempotency key that
      // belongs to an earlier, already-reversed disposal journal.
      if (!created) {
        throw new ConflictException('This disposal request key was already used; start a new disposal request');
      }

      const updated = await tx.fixedAsset.update({
        where: { id },
        data: {
          status: 'DISPOSED',
          disposalDate,
          disposalType: dto.disposalType,
          disposalProceeds: proceeds.toFixed(2),
          disposalEntryId: entry.id,
        },
      });
      return { asset: updated, entry, carryingAmount, difference, created: true };
    });
    if (result.created) await this.audit.record({
      userId: actorId,
      action: 'DISPOSE_ASSET',
      entity: 'FixedAsset',
      entityId: id,
      newData: {
        disposalType: dto.disposalType,
        proceeds: proceeds.toFixed(2),
        journalEntryId: result.entry?.id ?? result.asset.disposalEntryId ?? null,
        carryingAmount: result.carryingAmount.toFixed(2),
        gainOrLoss: result.difference.toFixed(2),
      },
    });
    return result.asset;
  }
}
