import { StatementsService } from './statements.service';

function account(id: string, code: string, type: string, normal = 'DEBIT') {
  return { id, code, nameAr: code, nameEn: code, type, normalBalance: normal, openingDebit: { toString: () => '0' }, openingCredit: { toString: () => '0' } };
}

describe('StatementsService', () => {
  it('subtracts sales and purchase returns in the VAT declaration', async () => {
    const prisma = {
      salesInvoice: { groupBy: jest.fn().mockResolvedValue([{ kind: 'SALE', _sum: { vatTotal: { toString: () => '100.00' } } }, { kind: 'RETURN', _sum: { vatTotal: { toString: () => '20.00' } } }]) },
      purchaseInvoice: { groupBy: jest.fn().mockResolvedValue([{ kind: 'PURCHASE', _sum: { vatTotal: { toString: () => '30.00' } } }, { kind: 'RETURN', _sum: { vatTotal: { toString: () => '5.00' } } }]) },
    } as any;
    const svc = new StatementsService(prisma, {} as any);
    await expect(svc.vatDeclaration('2026-01-01', '2026-01-31')).resolves.toEqual({
      from: '2026-01-01', to: '2026-01-31', outputVat: '80.00', inputVat: '25.00', netVat: '55.00',
    });
  });

  it('uses the configured COGS account instead of a hardcoded code prefix', async () => {
    const accounts = [account('rev', '40', 'REVENUE', 'CREDIT'), account('cogs', '999', 'EXPENSE'), account('opex', '51', 'EXPENSE')];
    const prisma = {
      account: { findMany: jest.fn().mockResolvedValue(accounts) },
      journalLine: { groupBy: jest.fn().mockResolvedValue([
        { accountId: 'rev', _sum: { debit: { toString: () => '0' }, credit: { toString: () => '500.00' } } },
        { accountId: 'cogs', _sum: { debit: { toString: () => '200.00' }, credit: { toString: () => '0' } } },
        { accountId: 'opex', _sum: { debit: { toString: () => '50.00' }, credit: { toString: () => '0' } } },
      ]) },
    } as any;
    const sys = { resolve: jest.fn().mockResolvedValue({ COGS: 'cogs' }) } as any;
    const result = await new StatementsService(prisma, sys).incomeStatement('2026-01-01', '2026-01-31');
    expect(sys.resolve).toHaveBeenCalledWith(['COGS']);
    expect(result.costOfGoodsSold.map((r) => r.code)).toEqual(['999']);
    expect(result.operatingExpenses.map((r) => r.code)).toEqual(['51']);
    expect(result).toMatchObject({ grossProfit: '300.00', netProfit: '250.00' });
  });
});
