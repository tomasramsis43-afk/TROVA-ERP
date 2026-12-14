import { Injectable } from '@nestjs/common';
import { Decimal, dec } from '@erp/accounting-engine';
import { PrismaService } from '../../../database/prisma.service';

@Injectable()
export class CurrencyReportsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Journal entries in presentation currency. Stored lines stay in EGP; amounts are divided by the entry rate. */
  async multiCurrency(currency?: string) {
    const entries = await this.prisma.journalEntry.findMany({
      where: {
        status: 'POSTED',
        ...(currency ? { currency: currency.toUpperCase() } : { currency: { not: 'EGP' } }),
      },
      include: { lines: { include: { account: { select: { code: true, nameAr: true, nameEn: true } } } } },
      orderBy: { entryDate: 'desc' },
      take: 500,
    });
    let totalDebit = new Decimal(0);
    let totalCredit = new Decimal(0);
    const rows = entries.map((e) => {
      const rate = dec(e.exchangeRate.toString());
      const lines = e.lines.map((l) => {
        const debit = dec(l.debit.toString()).div(rate);
        const credit = dec(l.credit.toString()).div(rate);
        totalDebit = totalDebit.plus(debit);
        totalCredit = totalCredit.plus(credit);
        return {
          id: l.id,
          account: l.account,
          debit: debit.toFixed(2),
          credit: credit.toFixed(2),
          description: l.description,
        };
      });
      return {
        id: e.id,
        number: e.number,
        entryDate: e.entryDate,
        description: e.description,
        source: e.source,
        currency: e.currency,
        exchangeRate: rate.toFixed(6),
        lines,
      };
    });
    return {
      count: rows.length,
      totalDebit: totalDebit.toFixed(2),
      totalCredit: totalCredit.toFixed(2),
      rows,
    };
  }
}
