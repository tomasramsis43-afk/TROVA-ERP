import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Decimal, InvalidLineError, MoneyInput, UnbalancedEntryError, dec, reverseLines, validateJournal } from '@erp/accounting-engine';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { requiresApproval } from '../approvals/approval-policy';
import { ApprovalPolicyService } from '../approvals/approval-policy.service';
import { CreateJournalDto, ReverseJournalDto, toDate } from '../dto/journal.dto';
import { JournalPostingService } from './journal-posting.service';

export interface JournalFilter {
  page: number;
  pageSize: number;
  status?: 'DRAFT' | 'POSTED';
  source?: string;
  from?: string;
  to?: string;
}

@Injectable()
export class JournalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly posting: JournalPostingService,
    private readonly audit: AuditService,
    private readonly policy: ApprovalPolicyService,
  ) {}

  /** Maker-checker for manual entries: at or above the threshold, the creator cannot be the one who posts. */
  private async assertNotSelfPosting(totalDebit: MoneyInput): Promise<void> {
    if (requiresApproval(totalDebit, await this.policy.journalThreshold())) {
      throw new ForbiddenException('Entries at or above the approval threshold must be posted by a different approver than their creator');
    }
  }

  async create(dto: CreateJournalDto, actorId: string) {
    if (dto.post) await this.assertNotSelfPosting(dto.lines.reduce((a, l) => a.plus(dec(l.debit ?? '0')), dec('0')));
    const { entry, created } = await this.posting.post({
      entryDate: toDate(dto.entryDate),
      description: dto.description,
      source: 'MANUAL',
      status: dto.post ? 'POSTED' : 'DRAFT',
      currency: dto.currency,
      exchangeRate: dto.exchangeRate,
      idempotencyKey: dto.idempotencyKey,
      createdById: actorId,
      lines: dto.lines,
    });
    if (created) {
      await this.audit.record({
        userId: actorId,
        action: dto.post ? 'CREATE_POST' : 'CREATE_DRAFT',
        entity: 'JournalEntry',
        entityId: entry.id,
        newData: { number: entry.number, description: entry.description },
      });
    }
    return entry;
  }

  async postDraft(id: string, actorId: string) {
    const initial = await this.prisma.journalEntry.findUnique({ where: { id }, include: { lines: true } });
    if (!initial) throw new NotFoundException('Journal entry not found');

    const posted = await this.prisma.$transaction(async (tx) => {
      // Serialize competing approvers and re-read the draft after acquiring its row lock.
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "JournalEntry"
        WHERE "id" = ${id} AND "organizationId" = ${initial.organizationId}
        FOR UPDATE`;
      if (!locked.length) throw new NotFoundException('Journal entry not found');
      const entry = await tx.journalEntry.findUnique({ where: { id }, include: { lines: true } });
      if (!entry) throw new NotFoundException('Journal entry not found');
      if (entry.status !== 'DRAFT') throw new ConflictException('Only draft entries can be posted');

      if (entry.createdById && entry.createdById === actorId) {
        await this.assertNotSelfPosting(entry.lines.reduce((a, l) => a.plus(dec(l.debit.toString())), dec('0')));
      }

      // Keep the same lock order as automatic posting and year-end close: period first, then accounts.
      await this.posting.assertPeriodOpen(tx, entry.entryDate, entry.organizationId);

      // Draft posting must share the same account locks as automatic posting;
      // otherwise an account could be deactivated while this draft is being approved.
      const accountIds = [...new Set(entry.lines.map((line) => line.accountId))];
      let accounts = await tx.account.findMany({ where: { id: { in: accountIds } } });
      if (accounts.length !== accountIds.length) throw new BadRequestException('Unknown account in journal lines');
      const organizationId = accounts[0]?.organizationId ?? null;
      if (accounts.some((account) => (account.organizationId ?? null) !== organizationId)) {
        throw new BadRequestException('Journal lines must use accounts from one organization');
      }
      const accountLocks = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "Account"
        WHERE "id" IN (${Prisma.join(accountIds)}) AND "organizationId" IS NOT DISTINCT FROM ${organizationId}
        ORDER BY "id" FOR UPDATE`;
      if (accountLocks.length !== accountIds.length) throw new BadRequestException('Unknown account in journal lines');
      accounts = await tx.account.findMany({ where: { id: { in: accountIds } } });
      if (accounts.length !== accountIds.length) throw new BadRequestException('Unknown account in journal lines');
      const badAccount = accounts.find((account) => !account.isActive || !account.isPostable);
      if (badAccount) throw new BadRequestException(`Account ${badAccount.code} is inactive or not postable`);

      try {
        validateJournal(
          entry.lines.map((l) => ({ accountId: l.accountId, debit: l.debit.toString(), credit: l.credit.toString() })),
        );
      } catch (e) {
        if (e instanceof UnbalancedEntryError || e instanceof InvalidLineError) throw new BadRequestException(e.message);
        throw e;
      }

      return tx.journalEntry.update({
        where: { id },
        data: { status: 'POSTED', postedById: actorId, postedAt: new Date() },
        include: { lines: true },
      });
    });
    await this.audit.record({
      userId: actorId,
      action: 'POST',
      entity: 'JournalEntry',
      entityId: id,
      oldData: { status: 'DRAFT' },
      newData: { status: 'POSTED' },
    });
    return posted;
  }


  /** Corrections never edit a posted entry: they add an equal and opposite one, linked and audited. */
  async reverse(id: string, dto: ReverseJournalDto, actorId: string) {
    const original = await this.prisma.journalEntry.findUnique({
      where: { id },
      include: { lines: true, reversal: true },
    });
    if (!original) throw new NotFoundException('Journal entry not found');

    // Reversing a disposal must restore the asset state in the same transaction
    // as the reversing journal; otherwise the register and general ledger diverge.
    if (original.source === 'FIXED_ASSET_DISPOSAL' && original.sourceId) {
      const result = await this.prisma.$transaction(async (tx) => {
        const journalLock = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "JournalEntry"
          WHERE "id" = ${id} AND "organizationId" = ${original.organizationId}
          FOR UPDATE`;
        if (!journalLock.length) throw new NotFoundException('Journal entry not found');
        const entry = await tx.journalEntry.findUnique({ where: { id }, include: { lines: true, reversal: true } });
        if (!entry) throw new NotFoundException('Journal entry not found');
        if (entry.reversal) return { entry: entry.reversal, created: false };
        if (entry.status !== 'POSTED') throw new BadRequestException('Only posted entries can be reversed');

        const initialAsset = await tx.fixedAsset.findUnique({ where: { disposalEntryId: entry.id } });
        if (!initialAsset) throw new ConflictException('Disposed asset linked to this journal was not found');
        const assetLock = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "FixedAsset"
          WHERE "id" = ${initialAsset.id} AND "organizationId" = ${initialAsset.organizationId}
          FOR UPDATE`;
        if (!assetLock.length) throw new NotFoundException('Fixed asset not found');
        const asset = await tx.fixedAsset.findUnique({ where: { id: initialAsset.id } });
        if (!asset || asset.status !== 'DISPOSED' || asset.disposalEntryId !== entry.id) {
          throw new ConflictException('Asset disposal state no longer matches the journal entry');
        }

        const posted = await this.posting.post({
          entryDate: dto.entryDate ? toDate(dto.entryDate) : entry.entryDate,
          description: `Reversal of #${entry.number}: ${dto.reason}`,
          source: 'REVERSAL',
          sourceId: entry.id,
          idempotencyKey: `reversal:${entry.id}`,
          reversesId: entry.id,
          createdById: actorId,
          lines: reverseLines(entry.lines.map((line) => ({
            accountId: line.accountId,
            debit: line.debit.toString(),
            credit: line.credit.toString(),
            description: line.description ?? undefined,
            partyType: (line.partyType as 'CUSTOMER' | 'SUPPLIER' | null) ?? undefined,
            partyId: line.partyId ?? undefined,
          }))),
        }, tx);

        await tx.fixedAsset.update({
          where: { id: asset.id },
          data: {
            status: 'ACTIVE',
            disposalDate: null,
            disposalType: null,
            disposalProceeds: '0',
            disposalEntryId: null,
          },
        });
        return { entry: posted.entry, created: posted.created };
      });

      if (result.created) {
        await this.audit.record({
          userId: actorId,
          action: 'REVERSE',
          entity: 'JournalEntry',
          entityId: original.id,
          newData: { reversalId: result.entry.id, assetReopened: true },
          reason: dto.reason,
        });
      }
      return result.entry;
    }

    if (original.status !== 'POSTED') throw new BadRequestException('Only posted entries can be reversed');
    if (original.reversal) throw new ConflictException('Entry has already been reversed');

    const { entry, created } = await this.posting.post({
      entryDate: dto.entryDate ? toDate(dto.entryDate) : original.entryDate,
      description: `Reversal of #${original.number}: ${dto.reason}`,
      source: 'REVERSAL',
      sourceId: original.id,
      idempotencyKey: `reversal:${original.id}`,
      reversesId: original.id,
      createdById: actorId,
      lines: reverseLines(
        original.lines.map((l) => ({
          accountId: l.accountId,
          debit: l.debit.toString(),
          credit: l.credit.toString(),
          description: l.description ?? undefined,
          partyType: (l.partyType as 'CUSTOMER' | 'SUPPLIER' | null) ?? undefined,
          partyId: l.partyId ?? undefined,
        })),
      ),
    });
    if (created) {
      await this.audit.record({
        userId: actorId,
        action: 'REVERSE',
        entity: 'JournalEntry',
        entityId: original.id,
        newData: { reversalId: entry.id, reversalNumber: entry.number },
        reason: dto.reason,
      });
    }
    return entry;
  }

  async list(f: JournalFilter) {
    const where: Prisma.JournalEntryWhereInput = {
      ...(f.status ? { status: f.status } : {}),
      ...(f.source ? { source: f.source } : {}),
      ...(f.from || f.to
        ? { entryDate: { ...(f.from ? { gte: toDate(f.from) } : {}), ...(f.to ? { lte: toDate(f.to) } : {}) } }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.journalEntry.findMany({
        where,
        orderBy: { number: 'desc' },
        skip: (f.page - 1) * f.pageSize,
        take: f.pageSize,
      }),
      this.prisma.journalEntry.count({ where }),
    ]);
    return { items, total, page: f.page, pageSize: f.pageSize };
  }

  async get(id: string) {
    const entry = await this.prisma.journalEntry.findUnique({
      where: { id },
      include: { lines: { include: { account: { select: { code: true, nameAr: true, nameEn: true } } } } },
    });
    if (!entry) throw new NotFoundException('Journal entry not found');
    return entry;
  }
}
