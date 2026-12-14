import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Decimal, dec, roundMoney } from '@erp/accounting-engine';
import { isReferencedError } from '../../common/utils/delete-guard';
import { AuthUser, branchScope } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../database/prisma.service';
import { SystemAccountsService } from '../accounting/accounts/system-accounts.service';
import { toDate } from '../accounting/dto/journal.dto';
import { JournalPostingService, Tx } from '../accounting/journal/journal-posting.service';
import { AuditService } from '../audit/audit.service';
import { CreateFinancialAccountDto, UpdateFinancialAccountDto } from './dto/treasury.dto';

@Injectable()
export class FinancialAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly posting: JournalPostingService,
    private readonly accounts: SystemAccountsService,
    private readonly audit: AuditService,
  ) {}

  async list(user: AuthUser) {
    const branch = branchScope(user);
    const items = await this.prisma.financialAccount.findMany({ where: branch ? { branchId: branch } : {}, orderBy: { code: 'asc' } });
    const balances = await this.balances(items.map((i) => i.glAccountId));
    return items.map((i) => ({ ...i, balance: balances.get(i.glAccountId) ?? '0.00' }));
  }

  /** Kinds (CASHBOX/BANK) of the given accounts, in the same order; unknown ids yield undefined. */
  async kindsOf(ids: ReadonlyArray<string | undefined>, actor?: AuthUser): Promise<Array<string | undefined>> {
    const wanted = ids.filter((x): x is string => Boolean(x));
    const branch = actor ? branchScope(actor) : null;
    const rows = wanted.length ? await this.prisma.financialAccount.findMany({ where: { id: { in: wanted }, ...(branch ? { branchId: branch } : {}) }, select: { id: true, kind: true } }) : [];
    if (branch && rows.length !== new Set(wanted).size) throw new NotFoundException('Financial account not found');
    const byId = new Map(rows.map((r) => [r.id, r.kind as string]));
    return ids.map((id) => (id ? byId.get(id) : undefined));
  }

  async get(id: string, user: AuthUser) {
    const fa = await this.prisma.financialAccount.findUnique({ where: { id } });
    this.assertBranch(fa, user);
    return { ...fa, balance: (await this.glBalance(fa.glAccountId)).toFixed(2) };
  }

  /** Full ledger statement for a cashbox or bank account with running balance and timestamps. */
  async statement(id: string, p: { from?: string; to?: string }, user: AuthUser) {
    const fa = await this.prisma.financialAccount.findUnique({ where: { id } });
    this.assertBranch(fa, user);
    const acc = await this.prisma.account.findUniqueOrThrow({ where: { id: fa.glAccountId } });
    const lines = await this.prisma.journalLine.findMany({
      where: { accountId: fa.glAccountId, entry: { status: 'POSTED' } },
      include: { entry: { select: { id: true, number: true, entryDate: true, createdAt: true, description: true, source: true, sourceId: true } } },
      orderBy: [{ entry: { entryDate: 'asc' } }, { entry: { number: 'asc' } }, { id: 'asc' }],
    });
    const from = p.from ? new Date(`${p.from}T00:00:00.000Z`) : undefined;
    const to = p.to ? new Date(`${p.to}T00:00:00.000Z`) : undefined;

    let running = dec(acc.openingDebit.toString()).minus(acc.openingCredit.toString());
    let opening = running;
    const rows: {
      entryId: string;
      entryNumber: number;
      entryDate: Date;
      createdAt: Date;
      source: string;
      sourceId: string | null;
      description: string;
      debit: string;
      credit: string;
      balance: string;
    }[] = [];

    for (const l of lines) {
      if (to && l.entry.entryDate > to) continue;
      const delta = dec(l.debit.toString()).minus(dec(l.credit.toString()));
      running = running.plus(delta);
      if (from && l.entry.entryDate < from) {
        opening = running;
        continue;
      }
      rows.push({
        entryId: l.entry.id,
        entryNumber: l.entry.number,
        entryDate: l.entry.entryDate,
        createdAt: l.entry.createdAt,
        source: l.entry.source,
        sourceId: l.entry.sourceId,
        description: l.description ?? l.entry.description,
        debit: l.debit.toString(),
        credit: l.credit.toString(),
        balance: running.toFixed(2),
      });
    }
    return {
      account: { id: fa.id, code: fa.code, kind: fa.kind, nameAr: fa.nameAr, nameEn: fa.nameEn },
      openingBalance: opening.toFixed(2),
      rows,
      closingBalance: running.toFixed(2),
    };
  }

  /** Balance straight from posted journal lines (plus the GL account's own opening balance). */
  async glBalance(glAccountId: string, tx?: Tx): Promise<Decimal> {
    const client = tx ?? this.prisma;
    const [acc, sums] = await Promise.all([
      client.account.findUniqueOrThrow({ where: { id: glAccountId } }),
      client.journalLine.aggregate({
        where: { accountId: glAccountId, entry: { status: 'POSTED' } },
        _sum: { debit: true, credit: true },
      }),
    ]);
    return dec(acc.openingDebit.toString())
      .minus(acc.openingCredit.toString())
      .plus(sums._sum.debit?.toString() ?? '0')
      .minus(sums._sum.credit?.toString() ?? '0');
  }

  private async balances(glIds: string[]): Promise<Map<string, string>> {
    if (glIds.length === 0) return new Map();
    const [accs, sums] = await Promise.all([
      this.prisma.account.findMany({ where: { id: { in: glIds } } }),
      this.prisma.journalLine.groupBy({
        by: ['accountId'],
        where: { accountId: { in: glIds }, entry: { status: 'POSTED' } },
        _sum: { debit: true, credit: true },
      }),
    ]);
    const out = new Map<string, string>();
    for (const a of accs) {
      const s = sums.find((x) => x.accountId === a.id)?._sum;
      out.set(
        a.id,
        dec(a.openingDebit.toString())
          .minus(a.openingCredit.toString())
          .plus(s?.debit?.toString() ?? '0')
          .minus(s?.credit?.toString() ?? '0')
          .toFixed(2),
      );
    }
    return out;
  }

  /** Serializes concurrent money movements on one account (row lock held until the transaction ends). */
  async lock(tx: Tx, id: string) {
    // Raw SQL bypasses the tenant middleware, so scope the row lock explicitly.
    const orgId = await this.prisma.tenantId();
    const branchId = this.prisma.branchId();
    const rows = orgId
      ? await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "FinancialAccount" WHERE "id" = ${id} AND "organizationId" = ${orgId} AND (${branchId}::text IS NULL OR "branchId" = ${branchId}) FOR UPDATE`
      : await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "FinancialAccount" WHERE "id" = ${id} AND (${branchId}::text IS NULL OR "branchId" = ${branchId}) FOR UPDATE`;
    if (rows.length === 0) throw new NotFoundException('Financial account not found');
    // The raw row lock checks tenant ownership; the Prisma read applies branch scoping.
    // A row may exist in another branch, so do not let findUniqueOrThrow leak a Prisma 500.
    const fa = await tx.financialAccount.findUnique({ where: { id } });
    if (!fa) throw new NotFoundException('Financial account not found');
    if (!fa.isActive) throw new BadRequestException(`Financial account ${fa.code} is inactive`);
    return fa;
  }

  /** Cash boxes cannot go negative; banks may be overdrawn. */
  async assertCanPay(tx: Tx, fa: { kind: string; code: string; glAccountId: string }, amount: Decimal): Promise<void> {
    if (fa.kind !== 'CASHBOX') return;
    const balance = await this.glBalance(fa.glAccountId, tx);
    if (balance.lt(amount)) {
      throw new BadRequestException(`Insufficient funds in cash box ${fa.code}: balance ${balance.toFixed(2)}, needed ${amount.toFixed(2)}`);
    }
  }

  async create(dto: CreateFinancialAccountDto, actor: AuthUser | string) {
    const actorId = typeof actor === 'string' ? actor : actor.id;
    const branchId = typeof actor === 'string' ? undefined : branchScope(actor) ?? undefined;
    if (await this.prisma.financialAccount.findUnique({ where: { code: dto.code } })) {
      throw new ConflictException('Code already exists');
    }
    const fa = await this.prisma.$transaction((tx) => this.createInTx(tx, dto, actorId, { branchId }));
    await this.audit.record({
      userId: actorId,
      action: 'CREATE',
      entity: 'FinancialAccount',
      entityId: fa.id,
      newData: { code: fa.code, kind: fa.kind, opening: dto.openingBalance ?? '0' } as Prisma.InputJsonValue,
    });
    return fa;
  }

  /** A representative's cash custody is system-managed: only a manager (representatives:approve) may edit or remove it. */
  private async assertCustodyAllowed(id: string, actor: AuthUser | string): Promise<void> {
    if (typeof actor === 'string' || actor.permissions.includes('representatives:approve')) return;
    const custody = await this.prisma.representative.findUnique({ where: { financialAccountId: id }, select: { id: true } });
    if (custody) throw new ForbiddenException('A representative custody account can only be changed by a manager (representatives:approve)');
  }

  /** Edits the display data (never the GL link) and keeps the GL account name in sync. */
  async update(id: string, dto: UpdateFinancialAccountDto, actor: AuthUser | string) {
    const actorId = typeof actor === 'string' ? actor : actor.id;
    const existing = await this.prisma.financialAccount.findUnique({ where: { id } });
    if (typeof actor !== 'string') this.assertBranch(existing, actor);
    else if (!existing) throw new NotFoundException('Financial account not found');
    await this.assertCustodyAllowed(id, actor);
    const fa = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.financialAccount.update({
        where: { id },
        data: {
          ...(dto.nameAr !== undefined ? { nameAr: dto.nameAr } : {}),
          ...(dto.nameEn !== undefined ? { nameEn: dto.nameEn } : {}),
          ...(dto.bankName !== undefined ? { bankName: dto.bankName || null } : {}),
          ...(dto.accountNumber !== undefined ? { accountNumber: dto.accountNumber || null } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      if (dto.nameAr !== undefined || dto.nameEn !== undefined) {
        await tx.account.update({
          where: { id: existing.glAccountId },
          data: {
            ...(dto.nameAr !== undefined ? { nameAr: dto.nameAr } : {}),
            ...(dto.nameEn !== undefined ? { nameEn: dto.nameEn } : {}),
          },
        });
      }
      return updated;
    });
    await this.audit.record({
      userId: actorId,
      action: 'UPDATE',
      entity: 'FinancialAccount',
      entityId: id,
      oldData: { nameAr: existing.nameAr, nameEn: existing.nameEn, isActive: existing.isActive },
      newData: dto as unknown as Prisma.InputJsonValue,
    });
    return fa;
  }

  /** Deletes an account that has no movements; otherwise deactivates it so history stays readable. */
  async remove(id: string, actor: AuthUser | string) {
    const actorId = typeof actor === 'string' ? actor : actor.id;
    const existing = await this.prisma.financialAccount.findUnique({ where: { id } });
    if (typeof actor !== 'string') this.assertBranch(existing, actor);
    else if (!existing) throw new NotFoundException('Financial account not found');
    await this.assertCustodyAllowed(id, actor);
    const balance = await this.glBalance(existing.glAccountId);
    if (!balance.isZero()) throw new ConflictException('Settle the account balance before deleting it');
    try {
      await this.prisma.financialAccount.delete({ where: { id } });
      await this.audit.record({ userId: actorId, action: 'DELETE', entity: 'FinancialAccount', entityId: id, oldData: { code: existing.code, nameAr: existing.nameAr } });
      return { deleted: true, deactivated: false };
    } catch (e) {
      if (!isReferencedError(e)) throw e;
      await this.prisma.financialAccount.update({ where: { id }, data: { isActive: false } });
      await this.audit.record({ userId: actorId, action: 'DEACTIVATE', entity: 'FinancialAccount', entityId: id, oldData: { code: existing.code } });
      return { deleted: false, deactivated: true };
    }
  }

  /**
   * Creates the cash box / bank account and its dedicated GL account inside the caller's transaction.
   * `glParentCode`/`glPrefix` let other modules (e.g. representative custody) place it elsewhere in the chart.
   */
  private assertBranch(fa: { branchId: string | null } | null, user: AuthUser): asserts fa is { branchId: string | null } {
    const branch = branchScope(user);
    if (!fa || (branch && fa.branchId !== branch)) throw new NotFoundException('Financial account not found');
  }

  async createInTx(
    tx: Tx,
    dto: CreateFinancialAccountDto,
    actorId: string,
    opts: { glParentCode?: string; glPrefix?: string; branchId?: string } = {},
  ) {
    if (dto.kind === 'BANK' && !dto.bankName) throw new BadRequestException('bankName is required for bank accounts');
    const opening = roundMoney(dto.openingBalance ?? '0');
    const prefix = opts.glPrefix ?? (dto.kind === 'BANK' ? '1102' : '1101');
    const parent = await tx.account.findUniqueOrThrow({ where: { code: opts.glParentCode ?? '11' } });
    const gl = await tx.account.create({
      data: {
        code: `${prefix}.${dto.code}`,
        nameAr: dto.nameAr,
        nameEn: dto.nameEn,
        type: 'ASSET',
        normalBalance: 'DEBIT',
        parentId: parent.id,
        isPostable: true,
      },
    });
    const created = await tx.financialAccount.create({
      data: {
        code: dto.code,
        kind: dto.kind,
        nameAr: dto.nameAr,
        nameEn: dto.nameEn,
        bankName: dto.bankName,
        accountNumber: dto.accountNumber,
        glAccountId: gl.id,
        branchId: opts.branchId,
      },
    });
    if (opening.gt(0)) {
      const acc = await this.accounts.resolve(['OPENING_EQUITY'], tx);
      await this.posting.post(
        {
          entryDate: toDate(dto.openingDate ?? new Date().toISOString()),
          description: `Opening balance: ${dto.code}`,
          source: 'OPENING_BALANCE',
          sourceId: created.id,
          idempotencyKey: `opening:fa:${created.id}`,
          createdById: actorId,
          lines: [
            { accountId: gl.id, debit: opening, credit: 0 },
            { accountId: acc.OPENING_EQUITY, debit: 0, credit: opening },
          ],
        },
        tx,
      );
    }
    return created;
  }
}
