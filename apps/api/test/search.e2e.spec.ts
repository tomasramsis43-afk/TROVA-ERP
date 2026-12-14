import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';

const enabled = Boolean(process.env.DATABASE_URL && process.env.SEED_ADMIN_EMAIL);
const d = enabled ? describe : describe.skip;
const uid = () => Math.random().toString(36).slice(2, 10);

d('global search (requires seeded PostgreSQL)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let admin: string;
  let rep: string;
  let tag: string;
  let customerId: string;
  let supplierId: string;
  let productId: string;
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  const find = (token: string, q: string, extra = '') => http.get(`/search?q=${encodeURIComponent(q)}${extra}`).set(bearer(token));

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
    http = request(app.getHttpServer());
    admin = (await http.post('/auth/login').send({ email: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD }).expect(200)).body.accessToken;

    tag = `SRCH${uid()}`.toUpperCase();
    customerId = (await http.post('/customers').set(bearer(admin)).send({ code: `C-${tag}`, nameAr: `عميل ${tag}` }).expect(201)).body.id;
    supplierId = (await http.post('/suppliers').set(bearer(admin)).send({ code: `S-${tag}`, nameAr: `مورد ${tag}` }).expect(201)).body.id;
    const unitId = (await http.post('/units').set(bearer(admin)).send({ code: `U-${tag}`, nameAr: 'قطعة', nameEn: 'Piece' }).expect(201)).body.id;
    productId = (await http.post('/products').set(bearer(admin)).send({ code: `P-${tag}`, barcode: `BC${tag}`, nameAr: `صنف ${tag}`, nameEn: `Item ${tag}`, baseUnitId: unitId }).expect(201)).body.id;

    const email = `srch-${uid()}@test.local`;
    await http.post('/users').set(bearer(admin)).send({ email, fullName: 'Search rep', password: 'long-password-123', roleCodes: ['REPRESENTATIVE'] }).expect(201);
    rep = (await http.post('/auth/login').send({ email, password: 'long-password-123' }).expect(200)).body.accessToken;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('refuses anonymous callers', async () => {
    await http.get('/search?q=abc').expect(401);
  });

  it('returns empty groups for a missing or too-short query', async () => {
    for (const q of ['', ' ', 'a']) {
      const body = (await find(admin, q).expect(200)).body;
      expect(body.customers).toEqual([]);
      expect(body.products).toEqual([]);
      expect(body.suppliers).toEqual([]);
    }
  });

  it('finds customers, suppliers and products by code, name and barcode', async () => {
    const byTag = (await find(admin, tag).expect(200)).body;
    expect(byTag.customers.map((c: any) => c.id)).toContain(customerId);
    expect(byTag.suppliers.map((s: any) => s.id)).toContain(supplierId);
    expect(byTag.products.map((p: any) => p.id)).toContain(productId);
    // case-insensitive, and the exact barcode matches
    expect((await find(admin, tag.toLowerCase()).expect(200)).body.customers.map((c: any) => c.id)).toContain(customerId);
    expect((await find(admin, `BC${tag}`).expect(200)).body.products.map((p: any) => p.id)).toContain(productId);
  });

  it('returns identifying fields only (no balances, costs or prices)', async () => {
    const p = (await find(admin, `P-${tag}`).expect(200)).body.products[0];
    expect(Object.keys(p).sort()).toEqual(['barcode', 'code', 'id', 'isActive', 'nameAr', 'nameEn']);
    const c = (await find(admin, `C-${tag}`).expect(200)).body.customers[0];
    expect(c).not.toHaveProperty('balance');
    expect(c).not.toHaveProperty('creditLimit');
  });

  it('honours the per-group limit', async () => {
    const limited = (await find(admin, tag, '&limit=1').expect(200)).body;
    for (const group of ['customers', 'suppliers', 'products', 'salesInvoices', 'purchaseInvoices']) {
      expect(limited[group].length).toBeLessThanOrEqual(1);
    }
  });

  it('only searches the groups the caller may view', async () => {
    const body = (await find(rep, tag).expect(200)).body;
    // REPRESENTATIVE can view customers and products, but not suppliers or purchases.
    expect(body.customers.map((c: any) => c.id)).toContain(customerId);
    expect(body.products.map((p: any) => p.id)).toContain(productId);
    expect(body.suppliers).toEqual([]);
    expect(body.purchaseInvoices).toEqual([]);
  });

  it('treats wildcard and injection-looking input as plain text', async () => {
    for (const q of ["%%", "_%", "' OR 1=1 --", '"; DROP TABLE "Customer"; --']) {
      const res = await find(admin, q).expect(200);
      expect(Array.isArray(res.body.customers)).toBe(true);
    }
  });
});
