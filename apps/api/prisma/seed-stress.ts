import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const TODAY = new Date().toISOString().slice(0, 10);

function money(n: number) {
  return n.toFixed(2);
}

async function main() {
  const org = await prisma.organization.findUniqueOrThrow({ where: { slug: 'default' } });
  const admin = await prisma.user.findFirstOrThrow({ where: { email: process.env.SEED_ADMIN_EMAIL?.toLowerCase() } });
  const branch = await prisma.branch.findUniqueOrThrow({ where: { code: 'MAIN' } });
  let mainWarehouse = await prisma.warehouse.findFirst({ where: { type: 'MAIN' } });
  if (!mainWarehouse) {
    mainWarehouse = await prisma.warehouse.create({
      data: { code: 'MAIN-WH', nameAr: 'المخزن الرئيسي', nameEn: 'Main Warehouse', type: 'MAIN', organizationId: org.id, branchId: branch.id },
    });
  }
  let units = await prisma.unit.findMany({ take: 5 });
  if (units.length === 0) {
    const u = await prisma.unit.create({ data: { code: 'PCS', nameAr: 'قطعة', nameEn: 'Piece', organizationId: org.id } });
    units = [u];
  }
  const baseUnit = units[0];

  const products: string[] = [];
  for (let i = 0; i < 50; i++) {
    const p = await prisma.product.create({
      data: {
        code: `STRESS-P-${i}`,
        nameAr: `منتج ${i}`,
        nameEn: `Product ${i}`,
        baseUnitId: baseUnit.id,
        retailPrice: money(10 + (i % 20)),
        wholesalePrice: money(8 + (i % 15)),
        purchasePrice: money(5 + (i % 10)),
        organizationId: org.id,
      },
    });
    products.push(p.id);
  }

  const customers: string[] = [];
  for (let i = 0; i < 100; i++) {
    const c = await prisma.customer.create({
      data: {
        code: `STRESS-C-${i}`,
        nameAr: `عميل ${i}`,
        nameEn: `Customer ${i}`,
        creditLimit: money(1000 + i * 50),
        organizationId: org.id,
      },
    });
    customers.push(c.id);
  }

  const suppliers: string[] = [];
  for (let i = 0; i < 30; i++) {
    const s = await prisma.supplier.create({
      data: {
        code: `STRESS-S-${i}`,
        nameAr: `مورد ${i}`,
        nameEn: `Supplier ${i}`,
        organizationId: org.id,
      },
    });
    suppliers.push(s.id);
  }

  for (let i = 0; i < 50; i++) {
    const supplierId = suppliers[i % suppliers.length];
    const lines = Array.from({ length: 10 }, (_, j) => ({
      productId: products[(i * 10 + j) % products.length],
      enteredQty: '20',
      baseQty: '20',
      unitPrice: money(5 + (j % 5)),
      lineNet: money(20 * (5 + (j % 5))),
      unitId: baseUnit.id,
    }));
    await prisma.purchaseInvoice.create({
      data: {
        invoiceDate: new Date(TODAY),
        supplierId,
        warehouseId: mainWarehouse.id,
        paymentKind: 'CREDIT',
        subtotal: '1000.00',
        vatTotal: '0.00',
        total: '1000.00',
        idempotencyKey: `stress-pur-${i}`,
        organizationId: org.id,
        createdById: admin.id,
        lines: { create: lines },
      },
    });
  }

  for (let i = 0; i < 1500; i++) {
    const customerId = i % 3 === 0 ? customers[i % customers.length] : null;
    const paymentKind = customerId ? (i % 2 === 0 ? 'CREDIT' : 'CASH') : 'CASH';
    const productId = products[i % products.length];
    await prisma.salesInvoice.create({
      data: {
        invoiceDate: new Date(TODAY),
        customerId: customerId ?? undefined,
        warehouseId: mainWarehouse.id,
        paymentKind,
        subtotal: '20.00',
        discountTotal: '0.00',
        vatTotal: '0.00',
        total: '20.00',
        idempotencyKey: `stress-sale-${i}`,
        organizationId: org.id,
        createdById: admin.id,
        lines: { create: [{ productId, warehouseId: mainWarehouse.id, unitId: baseUnit.id, enteredQty: '1', baseQty: '1', unitPrice: '20', discount: '0', lineNet: '20', unitCost: '5' }] },
      },
    });
  }

  console.log('seed-stress done: 50 products, 100 customers, 30 suppliers, 50 purchases, 1500 sales');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
