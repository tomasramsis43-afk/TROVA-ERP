import { NotFoundException } from '@nestjs/common';
import { FinancialAccountsService } from './financial-accounts.service';

describe('financial account row lock scope', () => {
  it('adds the caller branch predicate to the raw row lock', async () => {
    const queryRaw = jest.fn().mockResolvedValue([{ id: 'fa-1' }]);
    const tx = {
      $queryRaw: queryRaw,
      financialAccount: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'fa-1',
          code: 'BANK-1',
          isActive: true,
          branchId: 'branch-1',
        }),
      },
    };
    const prisma = {
      tenantId: jest.fn().mockResolvedValue('org-1'),
      branchId: jest.fn().mockReturnValue('branch-1'),
    };
    const service = new FinancialAccountsService(prisma as any, {} as any, {} as any, {} as any);

    await expect(service.lock(tx as any, 'fa-1')).resolves.toMatchObject({ id: 'fa-1' });

    const [sql, ...values] = queryRaw.mock.calls[0];
    expect((sql as TemplateStringsArray).join('?')).toContain('"branchId" =');
    expect(values).toContain('branch-1');
    expect(values).toContain('org-1');
  });

  it('returns not found when the tenant/branch-scoped lock finds no row', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      financialAccount: { findUnique: jest.fn() },
    };
    const prisma = {
      tenantId: jest.fn().mockResolvedValue('org-1'),
      branchId: jest.fn().mockReturnValue('branch-2'),
    };
    const service = new FinancialAccountsService(prisma as any, {} as any, {} as any, {} as any);

    await expect(service.lock(tx as any, 'fa-1')).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.financialAccount.findUnique).not.toHaveBeenCalled();
  });
});
