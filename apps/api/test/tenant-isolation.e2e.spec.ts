import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';

const enabled = Boolean(process.env.DATABASE_URL && process.env.SEED_ADMIN_EMAIL);
const d = enabled ? describe : describe.skip;
const uid = () => Math.random().toString(36).slice(2, 10);

d('company and branch isolation (requires seeded PostgreSQL)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let prisma: PrismaClient;
  let adminToken: string;
  let org2Token: string;
  let org2Id: string;
  let warehouseA: string;
  let warehouseB: string;
  let productId: string;
  let branchB: string;
  let keeperToken: string;
  const password = 'Isolation-Password-123';
  const admin = () => ({ Authorization: `Bearer ${adminToken}` });
  const org2 = () => ({ Authorization: `Bearer ${org2Token}` });
  const keeper = () => ({ Authorization: `Bearer ${keeperToken}` });
  const login = async (email: string, secret: string) =>
    (await http.post('/auth/login').send({ email, password: secret }).expect(200)).body.accessToken as string;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
    http = request(app.getHttpServer());
    prisma = new PrismaClient();

    adminToken = await login(process.env.SEED_ADMIN_EMAIL!, process.env.SEED_ADMIN_PASSWORD!);

    const s = uid();
    const org = await prisma.organization.create({
      data: { name: `Isolation org ${s}`, slug: `isolation-${s}`, plan: 'FREE', status: 'ACTIVE' },
    });
    org2Id = org.id;
    const adminRole = await prisma.role.findUniqueOrThrow({ where: { code: 'SYSTEM_ADMIN' } });
    const org2Email = `org2-${s}@test.local`;
    const org2User = await prisma.user.create({
      data: {
        email: org2Email,
        fullName: 'Org 2 Administrator',
        passwordHash: await bcrypt.hash(password, 10),
        organizationId: org.id,
        isActive: true,
      },
    });
    await prisma.userRole.create({ data: { userId: org2User.id, roleId: adminRole.id } });
    org2Token = await login(org2Email, password);

    const unit = await prisma.unit.create({
      data: { code: `U-${s}`, nameAr: 'piece', nameEn: 'Piece', organizationId: org.id },
    });
    const product = await prisma.product.create({
      data: {
        code: `P-${s}`,
        nameAr: 'test product',
        nameEn: 'Test product',
        baseUnitId: unit.id,
        purchasePrice: '10',
        retailPrice: '15',
        wholesalePrice: '14',
        organizationId: org.id,
      },
    });
    productId = product.id;
    const branchA = await prisma.branch.create({
      data: { code: `BA-${s}`, nameAr: 'branch a', nameEn: 'Branch A', organizationId: org.id },
    });
    branchB = (
      await prisma.branch.create({
        data: { code: `BB-${s}`, nameAr: 'branch b', nameEn: 'Branch B', organizationId: org.id },
      })
    ).id;
    warehouseA = (
      await prisma.warehouse.create({
        data: { code: `WA-${s}`, nameAr: 'wh a', nameEn: 'Warehouse A', organizationId: org.id, branchId: branchA.id },
      })
    ).id;
    warehouseB = (
      await prisma.warehouse.create({
        data: { code: `WB-${s}`, nameAr: 'wh b', nameEn: 'Warehouse B', organizationId: org.id, branchId: branchB },
      })
    ).id;

    await prisma.account.createMany({
      data: [
        {
          code: `INV-${s}`,
          nameAr: 'inventory',
          nameEn: 'Inventory',
          type: 'ASSET',
          normalBalance: 'DEBIT',
          isPostable: true,
          organizationId: org.id,
        },
        {
          code: `EQ-${s}`,
          nameAr: 'equity',
          nameEn: 'Opening equity',
          type: 'EQUITY',
          normalBalance: 'CREDIT',
          isPostable: true,
          organizationId: org.id,
        },
      ],
    });
    await http
      .put('/settings')
      .set(org2())
      .send({
        settings: [
          { key: 'accounts.INVENTORY', value: `INV-${s}` },
          { key: 'accounts.OPENING_EQUITY', value: `EQ-${s}` },
        ],
      })
      .expect(200);

    const roleCode = `BRANCH_OPS_${s.toUpperCase()}`;
    await http
      .post('/roles')
      .set(org2())
      .send({
        code: roleCode,
        nameAr: 'branch op',
        nameEn: 'Branch operator',
        permissionCodes: ['inventory:view', 'inventory:create'],
      })
      .expect(201);
    const keeperEmail = `keeper-${s}@test.local`;
    await http
      .post('/users')
      .set(org2())
      .send({ email: keeperEmail, fullName: 'Branch keeper', password, roleCodes: [roleCode], branchId: branchB })
      .expect(201);
    keeperToken = await login(keeperEmail, password);
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  it('stores settings per organization', async () => {
    const key = `test.setting.${uid()}`;
    await http.put('/settings').set(admin()).send({ settings: [{ key, value: 'admin-value' }] }).expect(200);
    await http.put('/settings').set(org2()).send({ settings: [{ key, value: 'org2-value' }] }).expect(200);

    const adminRows = (await http.get('/settings').set(admin()).expect(200)).body as Array<{ key: string; value: unknown }>;
    const org2Rows = (await http.get('/settings').set(org2()).expect(200)).body as Array<{ key: string; value: unknown }>;
    expect(adminRows.find((r) => r.key === key)?.value).toBe('admin-value');
    expect(org2Rows.find((r) => r.key === key)?.value).toBe('org2-value');
  });

  it('gives each organization its own fiscal periods', async () => {
    const created = await http
      .post('/fiscal-periods')
      .set(org2())
      .send({ name: `FY ${uid()}`, startDate: '2026-01-01', endDate: '2026-12-31' })
      .expect(201);

    const org2Periods = (await http.get('/fiscal-periods').set(org2()).expect(200)).body as Array<{ id: string }>;
    const adminPeriods = (await http.get('/fiscal-periods').set(admin()).expect(200)).body as Array<{ id: string }>;
    expect(org2Periods.some((p) => p.id === created.body.id)).toBe(true);
    expect(adminPeriods.some((p) => p.id === created.body.id)).toBe(false);
  });

  it('stamps raw-SQL stock balances with the owning organization', async () => {
    await http
      .post('/inventory/opening-stock')
      .set(org2())
      .send({
        date: '2026-06-01',
        warehouseId: warehouseA,
        idempotencyKey: randomUUID(),
        lines: [{ productId, quantity: '5', unitCost: '10' }],
      })
      .expect(201);

    const balance = await prisma.stockBalance.findFirst({ where: { warehouseId: warehouseA, productId } });
    expect(balance?.organizationId).toBe(org2Id);
    expect(Number(balance?.quantity)).toBe(5);

    const own = (await http.get(`/inventory/balances?warehouseId=${warehouseA}`).set(org2()).expect(200)).body;
    expect(own.items.some((i: { productId: string }) => i.productId === productId)).toBe(true);
    const foreign = (await http.get(`/inventory/balances?warehouseId=${warehouseA}`).set(admin()).expect(200)).body;
    expect(foreign.items.some((i: { productId: string }) => i.productId === productId)).toBe(false);
  });

  it('confines a branch user to their own branch', async () => {
    const warehouses = (await http.get('/warehouses').set(keeper()).expect(200)).body as Array<{ id: string; branchId: string }>;
    expect(warehouses.length).toBeGreaterThan(0);
    expect(warehouses.every((w) => w.branchId === branchB)).toBe(true);

    const foreign = (await http.get(`/inventory/balances?warehouseId=${warehouseA}`).set(keeper()).expect(200)).body;
    expect(foreign.items).toHaveLength(0);

    await http
      .post('/inventory/transfers')
      .set(keeper())
      .send({
        date: '2026-06-02',
        fromWarehouseId: warehouseA,
        toWarehouseId: warehouseB,
        lines: [{ productId, quantity: '1' }],
      })
      .expect(400);
  });
});
