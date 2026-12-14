import { Prisma } from '@prisma/client';
import { LedgerReportsService } from './ledger-reports.service';

describe('LedgerReportsService tenant isolation', () => {
  it('constrains both journal lines and their parent entries in the raw ledger query', async () => {
    const queryRaw = jest.fn().mockResolvedValue([]);
    const prisma = {
      account: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'account-a',
          code: '1000',
          nameAr: 'النقدية',
          nameEn: 'Cash',
          openingDebit: new Prisma.Decimal(0),
          openingCredit: new Prisma.Decimal(0),
        }),
      },
      openingAccountIds: jest.fn().mockResolvedValue(new Set(['account-a'])),
      tenantId: jest.fn().mockResolvedValue('tenant-a'),
      branchId: jest.fn().mockReturnValue('branch-a'),
      $queryRaw: queryRaw,
      journalLine: { count: jest.fn().mockResolvedValue(0) },
    };
    const service = new LedgerReportsService(prisma as any);

    await service.accountLedger('account-a', { page: 1, pageSize: 20 });

    expect(queryRaw).toHaveBeenCalledTimes(1);
    const call = queryRaw.mock.calls[0];
    // The service nests Prisma.sql fragments (tenant/branch filters) inside the tagged template, so the outer
    // strings array alone does not contain them. Re-render the call to get the full SQL and flattened values.
    const rendered = Prisma.sql(call[0], ...call.slice(1));
    const query = { sql: rendered.sql, values: rendered.values };
    const sql = query.sql;
    expect(sql).toContain('l."organizationId"');
    expect(sql).toContain('e."organizationId"');
    expect(sql).toContain('e."branchId"');
    expect(query.values).toContain('tenant-a');
    expect(query.values).toContain('branch-a');
    // The pagination total must apply the same branch scope as the rows it paginates.
    expect(prisma.journalLine.count.mock.calls[0][0].where.entry).toMatchObject({ branchId: 'branch-a' });
  });
});
