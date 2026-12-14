import { BadRequestException, Injectable } from '@nestjs/common';
import { dec } from '@erp/accounting-engine';
import { Prisma } from '@prisma/client';
import { InvalidLineError, JournalLineInput, UnbalancedEntryError, validateJournal } from '@erp/accounting-engine';
import { PrismaService } from '../../../database/prisma.service';
import { SystemAccountsService } from '../accounts/system-accounts.service';

export interface PostJournalInput {
  entryDate: Date;
  description: string;
  source: string;
  sourceId?: string;
  /** Same key => same entry. Required for automatic postings (invoices, receipts, offline sync). */
  idempotencyKey?: string;
  status?: 'DRAFT' | 'POSTED';
  /** Presentation currency; line amounts are always stored in the base currency (EGP). */
  currency?: string;
  /** One unit of `currency` in base currency. Defaults to 1. */
  exchangeRate?: string;
  createdById?: string;
  reversesId?: string;
  lines: JournalLineInput[];
}

export type Tx = Prisma.TransactionClient;

const WITH_LINES = { lines: true } satisfies Prisma.JournalEntryInclude;

/**
 * The only place journal entries are created. Every module (sales, purchases, treasury, ...)
 * posts through this service so validation, period checks and idempotency live in one place.
 */
@Injectable()
export class JournalPostingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: SystemAccountsService,
  ) {}

  /**
   * Creates the entry (or returns the existing one for the same idempotency key).
   * Pass `tx` to make the posting part of the caller's business transaction.
   */
  async post(input: PostJournalInput, tx?: Tx) {
    if (tx) return this.postWith(tx, input);
    try {
      return await this.prisma.$transaction((client) => this.postWith(client, input));
    } catch (e) {
      // Concurrent duplicate: the unique key rejected the second insert; return the winner.
      if (
        input.idempotencyKey &&
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        const existing = await this.prisma.journalEntry.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
          include: WITH_LINES,
        });
        if (existing) return { entry: existing, created: false };
      }
      throw e;
    }
  }

  async assertPeriodOpen(client: Tx, date: Date, organizationId?: string | null): Promise<string> {
    // Fiscal periods are per organization (unique on organizationId + dates), so the lookup must be
    // scoped to the posting organization; otherwise another tenant's period could be picked.
    const period = await client.fiscalPeriod.findFirst({
      where: { startDate: { lte: date }, endDate: { gte: date }, ...(organizationId ? { organizationId } : {}) },
    });
    if (!period) throw new BadRequestException('No fiscal period covers this date');

    // Serialize posting with close/reopen. The period row lock is held until the
    // caller's transaction commits, so closePeriod cannot pass its draft check
    // while a posting is still in flight (and vice versa).
    const lockedRows = await client.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "FiscalPeriod"
      WHERE "id" = ${period.id} AND "organizationId" = ${period.organizationId}
      FOR UPDATE`;
    if (!lockedRows.length) throw new BadRequestException('No fiscal period covers this date');
    const lockedPeriod = await client.fiscalPeriod.findFirst({ where: { id: period.id } });
    if (!lockedPeriod || lockedPeriod.status !== 'OPEN') {
      throw new BadRequestException('The fiscal period is closed');
    }
    return lockedPeriod.id;
  }

  /**
   * A party tag drives customer/supplier statements and aging. It may only sit on the
   * configured receivables/payables control account, and the party must exist and be active;
   * otherwise a manual journal could fabricate subledger activity without a source document.
   */
  private async assertPartyTags(client: Tx, lines: JournalLineInput[]) {
    const tagged = lines.filter((l) => l.partyType || l.partyId);
    if (tagged.length === 0) return;
    if (tagged.some((l) => !l.partyType || !l.partyId)) {
      throw new BadRequestException('A party tag requires both partyType and partyId');
    }
    const control = await this.accounts.resolve(['RECEIVABLES', 'PAYABLES'], client);
    const checked = new Map<string, boolean>();
    for (const line of tagged) {
      const key = `${line.partyType}:${line.partyId}`;
      const expected = line.partyType === 'CUSTOMER' ? control.RECEIVABLES : control.PAYABLES;
      if (line.accountId !== expected) {
        throw new BadRequestException('Party tags are only allowed on the receivables/payables control account');
      }
      if (!checked.has(key)) {
        const party =
          line.partyType === 'CUSTOMER'
            ? await client.customer.findFirst({ where: { id: line.partyId }, select: { isActive: true } })
            : await client.supplier.findFirst({ where: { id: line.partyId }, select: { isActive: true } });
        checked.set(key, party?.isActive === true);
      }
      if (!checked.get(key)) throw new BadRequestException(`${line.partyType} not found or inactive`);
    }
  }

  private async postWith(client: Tx, input: PostJournalInput) {
    if (input.idempotencyKey) {
      const existing = await client.journalEntry.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        include: WITH_LINES,
      });
      if (existing) return { entry: existing, created: false };
    }

    let validated;
    try {
      validated = validateJournal(input.lines);
    } catch (e) {
      if (e instanceof UnbalancedEntryError || e instanceof InvalidLineError) {
        throw new BadRequestException(e.message);
      }
      throw e;
    }

    // Plain (non-locking) read to learn the posting organization, so the period lookup below is
    // tenant-scoped. No row locks are taken here, so the period -> accounts lock order is unchanged.
    const accountIds = [...new Set(validated.lines.map((l) => l.accountId))];
    let accounts = await client.account.findMany({ where: { id: { in: accountIds } } });
    if (accounts.length !== accountIds.length) throw new BadRequestException('Unknown account in journal lines');
    const organizationId = accounts[0]?.organizationId ?? null;
    if (accounts.some((account) => (account.organizationId ?? null) !== organizationId)) {
      throw new BadRequestException('Journal lines must use accounts from one organization');
    }

    // Acquire the fiscal-period lock before account locks. Year-end close uses
    // this same order (period -> accounts), preventing a posting/close deadlock.
    const periodId = await this.assertPeriodOpen(client, input.entryDate, organizationId);

    // Lock every account in deterministic order. Account maintenance uses the same
    // lock before changing opening balances or active/postable state, so a posting
    // cannot race an opening-balance edit or use an account being deactivated.
    const lockedAccounts = await client.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "Account"
      WHERE "id" IN (${Prisma.join(accountIds)}) AND "organizationId" IS NOT DISTINCT FROM ${organizationId}
      ORDER BY "id" FOR UPDATE`;
    if (lockedAccounts.length !== accountIds.length) throw new BadRequestException('Unknown account in journal lines');
    accounts = await client.account.findMany({ where: { id: { in: accountIds } } });
    if (accounts.length !== accountIds.length) throw new BadRequestException('Unknown account in journal lines');
    const bad = accounts.find((a) => !a.isActive || !a.isPostable);
    if (bad) throw new BadRequestException(`Account ${bad.code} is inactive or not postable`);
    await this.assertPartyTags(client, validated.lines);

    const status = input.status ?? 'POSTED';
    const exchangeRate = dec(input.exchangeRate ?? '1');
    if (exchangeRate.lte(0)) throw new BadRequestException('Exchange rate must be positive');

    const entry = await client.journalEntry.create({
      data: {
        entryDate: input.entryDate,
        currency: (input.currency ?? 'EGP').toUpperCase(),
        exchangeRate: exchangeRate.toFixed(6),
        description: input.description,
        status,
        source: input.source,
        sourceId: input.sourceId,
        idempotencyKey: input.idempotencyKey,
        reversesId: input.reversesId,
        periodId,
        createdById: input.createdById,
        postedById: status === 'POSTED' ? input.createdById : undefined,
        postedAt: status === 'POSTED' ? new Date() : undefined,
        lines: {
          create: validated.lines.map((l) => ({
            accountId: l.accountId,
            debit: l.debit.toFixed(2),
            credit: l.credit.toFixed(2),
            description: l.description,
            partyType: l.partyType,
            partyId: l.partyId,
          })),
        },
      },
      include: WITH_LINES,
    });
    return { entry, created: true };
  }
}
