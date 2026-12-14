import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const TODAY = new Date().toISOString().slice(0, 10);

function money(n: number) { return n.toFixed(2); }

async function main() {
  const org = await prisma.organization.findUniqueOrThrow({ where: { slug: 'default' } });
  const branch = await prisma.branch.findUniqueOrThrow({ where: { code: 'MAIN' } });
  const admin = await prisma.user.findFirstOrThrow({ where: { email: process.env.SEED_ADMIN_EMAIL?.toLowerCase() } });
  const roles = await prisma.role.findMany();
  const roleByCode = new Map(roles.map((r) => [r.code, r.id]));
  const defaultBranch = branch;

  // --- Users for every role ---
  const passwordHash = await bcrypt.hash('Test1234!', 10);
  const userEmails: Record<string, string> = {};
  for (const code of ['GENERAL_MANAGER', 'ACCOUNTANT', 'WAREHOUSE_KEEPER', 'SALES_MANAGER', 'PURCHASING_MANAGER', 'HR']) {
    const email = `${code.toLowerCase()}@test.local`;
    userEmails[code] = email;
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) continue;
    const u = await prisma.user.create({
      data: { email, fullName: code.replace(/_/g, ' '), passwordHash, organizationId: org.id, branchId: defaultBranch.id, isActive: true },
    });
    const roleId = roleByCode.get(code);
    if (roleId) await prisma.userRole.create({ data: { userId: u.id, roleId } });
  }
  // REPRESENTATIVE user (linked to a representative later)
  const repEmail = 'representative@test.local';
  userEmails['REPRESENTATIVE'] = repEmail;
  let repUser = await prisma.user.findUnique({ where: { email: repEmail } });
  if (!repUser) {
    repUser = await prisma.user.create({ data: { email: repEmail, fullName: 'Representative User', passwordHash, organizationId: org.id, branchId: defaultBranch.id, isActive: true } });
    const roleId = roleByCode.get('REPRESENTATIVE');
    if (roleId) await prisma.userRole.create({ data: { userId: repUser.id, roleId } });
  }

  // --- Warehouse (ensure) ---
  let warehouse = await prisma.warehouse.findFirst({ where: { type: 'MAIN' } });
  if (!warehouse) warehouse = await prisma.warehouse.create({ data: { code: 'MAIN-WH', nameAr: 'المخزن الرئيسي', nameEn: 'Main Warehouse', type: 'MAIN', organizationId: org.id, branchId: defaultBranch.id } });

  // --- Unit ---
  let unit = await prisma.unit.findFirst();
  if (!unit) unit = await prisma.unit.create({ data: { code: 'PCS', nameAr: 'قطعة', nameEn: 'Piece', organizationId: org.id } });

  // --- 20 Employees (HR) ---
  const employees: string[] = [];
  for (let i = 0; i < 20; i++) {
    let e = await prisma.employee.findUnique({ where: { code: `EMP-${i}` } });
    if (!e) e = await prisma.employee.create({ data: { code: `EMP-${i}`, nameAr: `موظف ${i}`, nameEn: `Employee ${i}`, hireDate: new Date('2024-01-01'), baseSalary: money(500 + i * 50), allowance: money(i * 10), isActive: true, organizationId: org.id, branchId: defaultBranch.id } });
    employees.push(e.id);
  }

  // --- Representative + Vehicle + Custody ---
  const fa = await prisma.financialAccount.findFirst({ where: { code: 'MAIN' } }) ?? await prisma.financialAccount.create({
    data: { code: 'MAIN', kind: 'CASHBOX', nameAr: 'الخزينة الرئيسية', nameEn: 'Main Cashbox', glAccountId: (await prisma.account.findFirstOrThrow({ where: { code: '1101' } })).id, organizationId: org.id, branchId: defaultBranch.id },
  });
  const vehicleWh = await prisma.warehouse.create({ data: { code: `VWH-${Date.now()}`, nameAr: 'عهدة', nameEn: 'Custody', type: 'VEHICLE', organizationId: org.id, branchId: defaultBranch.id } });
  const vehicle = await prisma.vehicle.create({ data: { plateNumber: `VEH-${Date.now()}`, model: 'Toyota', warehouseId: vehicleWh.id, organizationId: org.id } });
  const parentAcc = await prisma.account.findFirstOrThrow({ where: { code: '11' } });
  const repGl = await prisma.account.create({ data: { code: `1101.REP-${Date.now()}`, nameAr: 'عهدة مندوب', nameEn: 'Rep Custody', type: 'ASSET', normalBalance: 'DEBIT', parentId: parentAcc.id, isPostable: true, organizationId: org.id } });
  const repFa = await prisma.financialAccount.create({ data: { code: `REP-${Date.now()}`, kind: 'CASHBOX', nameAr: 'عهدة مندوب', nameEn: 'Rep Custody', glAccountId: repGl.id, organizationId: org.id, branchId: defaultBranch.id } });
  const rep = await prisma.representative.create({
    data: { code: `REP-${Date.now()}`, nameAr: 'مندوب 1', nameEn: 'Rep 1', userId: repUser.id, vehicleId: vehicle.id, financialAccountId: repFa.id, isActive: true, organizationId: org.id },
  });

  // --- Products (ensure 10 more) ---
  const products: string[] = (await prisma.product.findMany({ take: 10 })).map((p) => p.id);
  if (products.length < 10) {
    for (let i = 0; i < 10; i++) {
      const p = await prisma.product.create({ data: { code: `COMP-P-${i}`, nameAr: `منتج ${i}`, nameEn: `Product ${i}`, baseUnitId: unit.id, retailPrice: money(10 + i), wholesalePrice: money(8 + i), purchasePrice: money(5 + i), organizationId: org.id } });
      products.push(p.id);
    }
  }

  // --- Customers & Suppliers (ensure) ---
  let customers = (await prisma.customer.findMany({ take: 5 })).map((c) => c.id);
  if (customers.length < 5) {
    for (let i = 0; i < 5; i++) {
      const c = await prisma.customer.create({ data: { code: `COMP-C-${i}`, nameAr: `عميل ${i}`, nameEn: `Customer ${i}`, creditLimit: money(5000), organizationId: org.id } });
      customers.push(c.id);
    }
  }
  let suppliers = (await prisma.supplier.findMany({ take: 3 })).map((s) => s.id);
  if (suppliers.length < 3) {
    for (let i = 0; i < 3; i++) {
      const s = await prisma.supplier.create({ data: { code: `COMP-S-${i}`, nameAr: `مورد ${i}`, nameEn: `Supplier ${i}`, organizationId: org.id } });
      suppliers.push(s.id);
    }
  }

  // --- Purchase invoices (10) ---
  for (let i = 0; i < 10; i++) {
    await prisma.purchaseInvoice.create({
      data: { invoiceDate: new Date(TODAY), supplierId: suppliers[i % suppliers.length], warehouseId: warehouse.id, paymentKind: 'CREDIT', subtotal: '100.00', vatTotal: '0.00', total: '100.00', idempotencyKey: `comp-pur-${i}-${Date.now()}`, organizationId: org.id, createdById: admin.id,
        lines: { create: [{ productId: products[i % products.length], warehouseId: warehouse.id, unitId: unit.id, enteredQty: '10', baseQty: '10', unitPrice: '10', lineNet: '100', unitCost: '10' }] } },
    });
  }

  // --- Sales invoices (20: cash + credit) ---
  for (let i = 0; i < 20; i++) {
    const isCredit = i % 2 === 0;
    await prisma.salesInvoice.create({
      data: { invoiceDate: new Date(TODAY), customerId: isCredit ? customers[i % customers.length] : undefined, warehouseId: warehouse.id, paymentKind: isCredit ? 'CREDIT' : 'CASH', subtotal: '20.00', discountTotal: '0.00', vatTotal: '0.00', total: '20.00', idempotencyKey: `comp-sale-${i}-${Date.now()}`, organizationId: org.id, createdById: admin.id, representativeId: rep.id,
        lines: { create: [{ productId: products[i % products.length], warehouseId: warehouse.id, unitId: unit.id, enteredQty: '1', baseQty: '1', unitPrice: '20', discount: '0', lineNet: '20', unitCost: '5' }] } },
    });
  }

  // --- Vouchers (5 receipts) ---
  for (let i = 0; i < 5; i++) {
    await prisma.voucher.create({
      data: { type: 'RECEIPT', voucherDate: new Date(TODAY), amount: '50.00', financialAccountId: fa.id, description: `Receipt ${i}`, status: 'POSTED', idempotencyKey: `comp-vch-${i}-${Date.now()}`, organizationId: org.id, createdById: admin.id },
    });
  }

  // --- Attendance (5 records) ---
  for (let i = 0; i < 5; i++) {
    const emp = employees[i];
    await prisma.attendance.create({ data: { employeeId: emp, date: new Date(TODAY), status: 'PRESENT', organizationId: org.id } });
  }

  // --- Leave request ---
  await prisma.leaveRequest.create({ data: { employeeId: employees[0], type: 'ANNUAL', fromDate: new Date(TODAY), toDate: new Date(TODAY), days: 1, status: 'PENDING', organizationId: org.id } });

  console.log('comprehensive seed done: 8 users (all roles), 20 employees, 1 rep, 10 purchases, 20 sales, 5 vouchers, 5 attendance');
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
