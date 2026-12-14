import { BudgetsService } from './budgets.service';

describe('BudgetsService.variance', () => {
  it('compares annual actuals only with annual budgets when no month is given', async () => {
    const budget = { id: 'b1', year: 2026, month: 0, accountId: 'a1', amount: { toString: () => '1000' }, note: null, account: { code: '1', nameAr: 'x', nameEn: 'x' } };
    const prisma = {
      budget: { findMany: jest.fn().mockResolvedValue([budget]) },
      journalLine: { findMany: jest.fn().mockResolvedValue([]) },
    } as any;
    const svc = new BudgetsService(prisma);
    const list = jest.spyOn(svc, 'list').mockResolvedValue([budget] as never);

    const result = await svc.variance(2026);

    expect(list).toHaveBeenCalledWith(2026, 0);
    expect(result.rows).toHaveLength(1);
    expect(result.totals.budget).toBe('1000.00');
  });
});
