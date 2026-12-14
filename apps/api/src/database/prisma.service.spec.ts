import { ForbiddenException } from '@nestjs/common';
import { PrismaService, upsertCreateArgs } from './prisma.service';

/** Tenant scoping rewrites findUnique to findFirst; composite selectors must be flattened. */
describe('PrismaService tenant query rewriting', () => {
  const service = new PrismaService();

  it('expands a composite unique selector into flat fields', () => {
    const flat = service['flattenUniqueWhere']('CustomerPrice', {
      customerId_productId: { customerId: 'c1', productId: 'p1' },
    });
    expect(flat).toEqual({ customerId: 'c1', productId: 'p1' });
  });

  it('expands the representative closing selector with a filter value', () => {
    const date = {};
    const flat = service['flattenUniqueWhere']('RepClosing', {
      representativeId_closingDate: { representativeId: 'r1', closingDate: date },
    });
    expect(flat).toEqual({ representativeId: 'r1', closingDate: date });
  });

  it('leaves ordinary unique fields and filters untouched', () => {
    const flat = service['flattenUniqueWhere']('Customer', {
      id: 'c1',
      AND: [{ isActive: true }],
    });
    expect(flat).toEqual({ id: 'c1', AND: [{ isActive: true }] });
  });

  it('drops upsert-only keys when converting a missing row to a create', () => {
    const args = upsertCreateArgs({
      where: { employeeId_date: { employeeId: 'e1', date: '2026-01-01' } },
      create: { employeeId: 'e1', date: '2026-01-01', status: 'PRESENT' },
      update: { status: 'ABSENT' },
      select: { id: true },
    });
    expect(args).toEqual({
      data: { employeeId: 'e1', date: '2026-01-01', status: 'PRESENT' },
      select: { id: true },
    });
  });
});

describe('PrismaService branch scoping', () => {
  const service = new PrismaService();

  it('confines documents to their own branch (direct branchId)', () => {
    expect(service['branchWhere']('SalesInvoice', 'b1')).toEqual({ branchId: 'b1' });
    expect(service['branchWhere']('PurchaseInvoice', 'b1')).toEqual({ branchId: 'b1' });
    expect(service['branchWhere']('StockMovement', 'b1')).toEqual({ branchId: 'b1' });
    expect(service['branchWhere']('Voucher', 'b1')).toEqual({ branchId: 'b1' });
    expect(service['branchWhere']('StockTransfer', 'b1')).toEqual({ branchId: 'b1' });
    expect(service['branchWhere']('ApprovalRequest', 'b1')).toEqual({ branchId: 'b1' });
    expect(service['branchWhere']('AuditLog', 'b1')).toEqual({ branchId: 'b1' });
  });

  it('scopes warehouses and branches directly', () => {
    expect(service['branchWhere']('Warehouse', 'b1')).toEqual({ branchId: 'b1' });
    expect(service['branchWhere']('Branch', 'b1')).toEqual({ id: 'b1' });
  });

  it('scopes treasury, ledger and HR records to the actor branch', () => {
    expect(service['branchWhere']('FinancialAccount', 'b1')).toEqual({ branchId: 'b1' });
    expect(service['branchWhere']('JournalEntry', 'b1')).toEqual({ branchId: 'b1' });
    expect(service['branchWhere']('PayrollRun', 'b1')).toEqual({ branchId: 'b1' });
    expect(service['branchWhere']('Employee', 'b1')).toEqual({ branchId: 'b1' });
  });

  it('inherits the branch through parent relations', () => {
    expect(service['branchWhere']('JournalLine', 'b1')).toEqual({ entry: { branchId: 'b1' } });
    expect(service['branchWhere']('SalesInvoiceLine', 'b1')).toEqual({ invoice: { branchId: 'b1' } });
    expect(service['branchWhere']('PurchaseInvoiceLine', 'b1')).toEqual({ invoice: { branchId: 'b1' } });
    // Inventory balances and FIFO layers have no branchId of their own; their warehouse owns the branch.
    expect(service['branchWhere']('StockBalance', 'b1')).toEqual({ warehouse: { branchId: 'b1' } });
    expect(service['branchWhere']('StockLayer', 'b1')).toEqual({ warehouse: { branchId: 'b1' } });
    expect(service['branchWhere']('CashboxClosing', 'b1')).toEqual({ financialAccount: { branchId: 'b1' } });
    expect(service['branchWhere']('BankReconciliation', 'b1')).toEqual({ financialAccount: { branchId: 'b1' } });
    expect(service['branchWhere']('ReconciledLine', 'b1')).toEqual({ reconciliation: { financialAccount: { branchId: 'b1' } } });
    expect(service['branchWhere']('Cheque', 'b1')).toEqual({ branchId: 'b1' });
    expect(service['branchWhere']('PayrollLine', 'b1')).toEqual({ run: { branchId: 'b1' } });
    expect(service['branchWhere']('Attendance', 'b1')).toEqual({ employee: { branchId: 'b1' } });
    expect(service['branchWhere']('RouteVisit', 'b1')).toEqual({
      representative: { financialAccount: { branchId: 'b1' } },
    });
    expect(service['branchWhere']('CommissionEntry', 'b1')).toEqual({
      representative: { financialAccount: { branchId: 'b1' } },
    });
  });

  it('stamps the actor branch on branch-owned records', () => {
    const row: Record<string, unknown> = {};
    service['stampBranchCreate'](row, 'JournalEntry', 'b1');
    expect(row.branchId).toBe('b1');
  });

  it('leaves organization-wide master data unrestricted', () => {
    expect(service['branchWhere']('Customer', 'b1')).toBeNull();
    expect(service['branchWhere']('Product', 'b1')).toBeNull();
  });

  it('combines the existing predicate with the branch predicate', () => {
    expect(service['mergeWhere']({ id: 'x' }, { warehouse: { branchId: 'b1' } })).toEqual({
      AND: [{ id: 'x' }, { warehouse: { branchId: 'b1' } }],
    });
    expect(service['mergeWhere']({ id: 'x' }, null)).toEqual({ id: 'x' });
  });

  it('collects warehouse ids from nested writes', () => {
    const ids = new Set<string>();
    service['collectWarehouseIds'](
      'SalesInvoice',
      {
        warehouseId: 'w1',
        lines: { create: [{ warehouseId: 'w2' }, { warehouseId: 'w3' }] },
      },
      ids,
    );
    expect([...ids].sort()).toEqual(['w1', 'w2', 'w3']);
  });

  it('collects a connected warehouse id on update', () => {
    const ids = new Set<string>();
    service['collectWarehouseIds']('SalesInvoice', { warehouse: { connect: { id: 'w9' } } }, ids);
    expect([...ids]).toEqual(['w9']);
  });

  it('stamps the actor branch on newly branch-owned operational documents', () => {
    for (const model of ['SalesInvoice', 'PurchaseInvoice', 'Voucher', 'StockMovement', 'StockTransfer', 'ApprovalRequest', 'AuditLog']) {
      const row: Record<string, unknown> = {};
      service['stampBranchCreate'](row, model, 'b1');
      expect(row.branchId).toBe('b1');
    }
  });

  it('rejects a write that assigns a record to another branch', async () => {
    await expect(service['assertBranchWrites']('SalesInvoice', { branchId: 'b2' }, 'b1', 'o1')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('allows a write that keeps the record in the actor branch', async () => {
    await expect(service['assertBranchWrites']('SalesInvoice', { branchId: 'b1' }, 'b1', 'o1')).resolves.toBeUndefined();
  });

  it('allows a write with no explicit branchId (stamped from context)', async () => {
    await expect(service['assertBranchWrites']('SalesInvoice', {}, 'b1', 'o1')).resolves.toBeUndefined();
  });
});
