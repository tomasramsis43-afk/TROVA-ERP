import { Injectable } from '@nestjs/common';
import { Decimal, dec } from '@erp/accounting-engine';
import { PrismaService } from '../../../database/prisma.service';
import { UpsertBudgetDto } from '../dto/budget.dto';

function monthRange(year: number, month: number) {
  const from = new Date(Date.UTC(year, Math.max(0, month - 1), 1));
  const to = month === 0
    ? new Date(Date.UTC(year, 11, 31))
    : new Date(Date.UTC(year, month, 0));
  return { from, to };
}

@Injectable()
export class BudgetsService {
  constructor(private readonly prisma: PrismaService) {}

  async upsert(dto: UpsertBudgetDto) {
    return this.prisma.budget.upsert({
      where: { year_month_accountId: { year: dto.year, month: dto.month, accountId: dto.accountId } },
      update: { amount: dto.amount, note: dto.note },
      create: { year: dto.year, month: dto.month, accountId: dto.accountId, amount: dto.amount, note: dto.note },
      include: { account: { select: { code: true, nameAr: true, nameEn: true } } },
    });
  }

  async list(year?: number, month?: number) {
    return this.prisma.budget.findMany({
      where: { ...(year !== undefined ? { year } : {}), ...(month !== undefined ? { month } : {}) },
      include: { account: { select: { code: true, nameAr: true, nameEn: true } } },
      orderBy: [{ year: 'desc' }, { month: 'desc' }, { account: { code: 'asc' } }],
    });
  }

  /**
   * Budget vs actual from POSTED journals; actuals respect each account's normal balance.
   * Omitting month means the annual budget (month 0). Comparing annual actuals against every
   * monthly budget row would multiply both budget and actual, so it is deliberately avoided.
   */
  async variance(year: number, month?: number) {
    const scope = month === undefined ? 0 : month;
    const budgets = await this.list(year, scope);
    if (budgets.length === 0) return { year, month: scope, rows: [], totals: { budget: '0.00', actual: '0.00', variance: '0.00' } };
    const { from, to } = monthRange(year, scope);
    const accountIds = [...new Set(budgets.map((b) => b.accountId))];
    const lines = await this.prisma.journalLine.findMany({
      where: { accountId: { in: accountIds }, entry: { status: 'POSTED', entryDate: { gte: from, lte: to } } },
      select: { accountId: true, debit: true, credit: true, account: { select: { normalBalance: true } } },
    });
    const actualByAccount = new Map<string, Decimal>();
    for (const line of lines) {
      const movement = line.account.normalBalance === 'DEBIT'
        ? dec(line.debit.toString()).minus(line.credit.toString())
        : dec(line.credit.toString()).minus(line.debit.toString());
      actualByAccount.set(line.accountId, (actualByAccount.get(line.accountId) ?? new Decimal(0)).plus(movement));
    }
    let totalBudget = new Decimal(0);
    let totalActual = new Decimal(0);
    const rows = budgets.map((b) => {
      const budget = dec(b.amount.toString());
      const actual = actualByAccount.get(b.accountId) ?? new Decimal(0);
      totalBudget = totalBudget.plus(budget);
      totalActual = totalActual.plus(actual);
      return {
        id: b.id,
        year: b.year,
        month: b.month,
        accountId: b.accountId,
        account: b.account,
        budget: budget.toFixed(2),
        actual: actual.toFixed(2),
        variance: actual.minus(budget).toFixed(2),
        note: b.note,
      };
    });
    return {
      year,
      month: scope,
      rows,
      totals: {
        budget: totalBudget.toFixed(2),
        actual: totalActual.toFixed(2),
        variance: totalActual.minus(totalBudget).toFixed(2),
      },
    };
  }
}
