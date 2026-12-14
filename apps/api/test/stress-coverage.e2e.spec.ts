import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';

const enabled = Boolean(process.env.DATABASE_URL && process.env.SEED_ADMIN_EMAIL);
const d = enabled ? describe : describe.skip;

d('stress coverage: exercises every major module against seeded data', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let admin: string;
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
    http = request(app.getHttpServer());
    admin = (await http.post('/auth/login').send({ email: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD }).expect(200)).body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  // Never fail the suite on a single non-2xx (e.g. empty data); only server errors (5xx) count.
  const safeGet = async (path: string) => {
    const res = await http.get(path).set(bearer(admin));
    expect(res.status).toBeLessThan(500);
    return res;
  };

  it('health + metrics + alerts respond', async () => {
    await http.get('/health/live').expect(200);
    await http.get('/health/ready').expect(200);
    await safeGet('/health/metrics');
    await safeGet('/health/alerts');
    await safeGet('/health/integrations');
  });

  it('catalog + products + warehouses + branches', async () => {
    await safeGet('/units');
    await safeGet('/product-categories');
    await safeGet('/products?pageSize=5');
    await safeGet('/warehouses');
    await safeGet('/branches');
  });

  it('parties + routes + representatives + vehicles', async () => {
    await safeGet('/customers?pageSize=5');
    await safeGet('/suppliers?pageSize=5');
    await safeGet('/routes');
    await safeGet('/geo-areas');
    await safeGet('/representatives?pageSize=5');
    await safeGet('/vehicles?pageSize=5');
  });

  it('sales + purchases + treasury + inventory', async () => {
    await safeGet('/sales/invoices?pageSize=5');
    await safeGet('/sales/orders?pageSize=5');
    await safeGet('/purchases/invoices?pageSize=5');
    await safeGet('/purchases/orders?pageSize=5');
    await safeGet('/treasury/vouchers?pageSize=5');
    await safeGet('/treasury/cheques?pageSize=5');
    await safeGet('/inventory/balances?warehouseId=');
    await safeGet('/inventory/movements?pageSize=5');
  });

  it('accounting + reports + admin', async () => {
    await safeGet('/accounting/accounts');
    await safeGet('/accounting/journal-entries?pageSize=5');
    await safeGet('/fiscal-periods');
    await safeGet('/settings');
    await safeGet('/roles');
    await safeGet('/permissions');
    await safeGet('/reports/dashboard');
    await safeGet('/reports/inventory/low-stock');
    await safeGet('/reports/aging/customers');
  });

  it('hr + audit', async () => {
    await safeGet('/hr/employees?pageSize=5');
    await safeGet('/audit-logs?pageSize=5');
  });
});
