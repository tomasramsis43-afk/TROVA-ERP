import { InventoryReportsService } from './inventory-reports.service';

describe('InventoryReportsService branch isolation', () => {
  const branchId = 'branch-a';
  let prisma: any;
  let service: InventoryReportsService;

  beforeEach(() => {
    prisma = {
      branchId: jest.fn().mockReturnValue(branchId),
      product: { findMany: jest.fn() },
      stockBalance: { findMany: jest.fn(), groupBy: jest.fn() },
      stockMovement: { groupBy: jest.fn() },
    };
    service = new InventoryReportsService(prisma, {} as any);
  });

  it('limits low-stock balance aggregation to warehouses in the active branch', async () => {
    prisma.product.findMany.mockResolvedValue([
      {
        id: 'p1',
        code: 'P1',
        nameAr: 'صنف',
        nameEn: 'Product',
        reorderLevel: '5',
        minLevel: '3',
        balances: [{ quantity: '2' }],
      },
    ]);

    const result = await service.lowStock();

    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          balances: expect.objectContaining({
            where: { warehouse: { branchId } },
          }),
        }),
      }),
    );
    expect(result).toHaveLength(1);
    expect(result[0].onHand).toBe('2.0000');
    expect(result[0].shortfall).toBe('3.0000');
  });

  it('limits overstock balance aggregation to warehouses in the active branch', async () => {
    prisma.product.findMany.mockResolvedValue([
      {
        id: 'p2',
        code: 'P2',
        nameAr: 'صنف زائد',
        nameEn: 'Overstocked product',
        maxLevel: '5',
        avgCost: '3',
        balances: [{ quantity: '8' }],
      },
    ]);

    const result = await service.overstock();

    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          balances: expect.objectContaining({
            where: { warehouse: { branchId } },
          }),
        }),
      }),
    );
    expect(result).toHaveLength(1);
    expect(result[0].excess).toBe('3.0000');
    expect(result[0].excessValue).toBe('9.00');
  });

  it('keeps an explicitly selected warehouse within the active branch filter', async () => {
    prisma.product.findMany.mockResolvedValue([]);
    await service.lowStock('warehouse-a');
    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          balances: expect.objectContaining({
            where: { warehouseId: 'warehouse-a', warehouse: { branchId } },
          }),
        }),
      }),
    );
  });
});
