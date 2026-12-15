import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';

const enabled = Boolean(process.env.DATABASE_URL && process.env.SEED_ADMIN_EMAIL);
const d = enabled ? describe : describe.skip;
const uid = () => Math.random().toString(36).slice(2, 10);

d('anomalies (end to end, requires seeded PostgreSQL)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let token: string;
  const auth = () => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
    http = request(app.getHttpServer());
    token = (await http.post('/auth/login').send({ email: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD }).expect(200)).body.accessToken;
  });

  afterAll(async () => { await app.close(); });

  it('is closed to anonymous callers and rejects malformed dates', async () => {
    await http.get('/anomalies').expect(401);
    await http.get('/anomalies?from=yesterday').set(auth()).expect(400);
  });

  it('reviews the period and flags a customer registered without a phone', async () => {
    const code = `NP-${uid()}`;
    await http.post('/customers').set(auth()).send({ code, nameAr: 'عميل بدون هاتف', nameEn: 'No phone' }).expect(201);
    const res = (await http.get('/anomalies').set(auth()).expect(200)).body;
    expect(res.totals.all).toBe(res.findings.length);
    expect(res.totals.HIGH + res.totals.MEDIUM + res.totals.LOW).toBe(res.totals.all);
    const hit = res.findings.find((f: { rule: string; detailAr: string }) => f.rule === 'CUSTOMER_NO_PHONE' && f.detailAr.includes(code));
    expect(hit).toMatchObject({ category: 'ENTRY', severity: 'LOW' });
  });

  it('never reviews more than 31 days at once', async () => {
    const res = (await http.get('/anomalies?from=2020-01-01&to=2026-12-15').set(auth()).expect(200)).body;
    expect(res.to).toBe('2026-12-15');
    expect(res.from).toBe('2026-11-15');
  });
});
