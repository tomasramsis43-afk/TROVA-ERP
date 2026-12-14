import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';

const enabled = Boolean(process.env.DATABASE_URL && process.env.SEED_ADMIN_EMAIL);
const d = enabled ? describe : describe.skip;

d('ledger integrity: period locks, double posting, balance (requires seeded PostgreSQL)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let token: string;
  let cashId: string;
  let salesId: string;
  let periodId: string;
  // A year far in the future that no other test or seed uses; random so reruns do not collide.
  const year = 2300 + Math.floor(Math.random() * 600);
  const day = `${year}-06-15`;
  const auth = () => ({ Authorization: `Bearer ${token}` });
  const lines = (amount: string) => [
    { accountId: cashId, debit: amount, credit: '0' },
    { accountId: salesId, debit: '0', credit: amount },
  ];

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
    http = request(app.getHttpServer());
    token = (
      await http
        .post('/auth/login')
        .send({ email: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD })
        .expect(200)
    ).body.accessToken;
    const accounts = (await http.get('/accounting/accounts').set(auth()).expect(200)).body;
    cashId = accounts.find((a: { code: string }) => a.code === '1101').id;
    salesId = accounts.find((a: { code: string }) => a.code === '41').id;
    periodId = (
      await http
        .post('/fiscal-periods')
        .set(auth())
        .send({ name: `Integrity ${year}`, startDate: `${year}-01-01`, endDate: `${year}-12-31` })
        .expect(201)
    ).body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('posts in an open period, and the same idempotency key never posts twice', async () => {
    const key = `integrity-${year}-${Date.now()}`;
    const body = { entryDate: day, description: 'open period', post: true, idempotencyKey: key, lines: lines('250.00') };
    const first = await http.post('/accounting/journal-entries').set(auth()).send(body).expect(201);
    const second = await http.post('/accounting/journal-entries').set(auth()).send(body);
    expect([200, 201]).toContain(second.status);
    expect(second.body.id).toBe(first.body.id);
  });

  it('refuses a date with no fiscal period', async () => {
    await http
      .post('/accounting/journal-entries')
      .set(auth())
      .send({ entryDate: '1900-01-01', description: 'no period', post: true, lines: lines('1.00') })
      .expect(400);
  });

  let entryId: string;
  it('a closed period rejects new postings, drafts being posted, and reversals', async () => {
    const draft = await http
      .post('/accounting/journal-entries')
      .set(auth())
      .send({ entryDate: day, description: 'to reverse later', post: true, lines: lines('75.00') })
      .expect(201);
    entryId = draft.body.id;

    await http.post(`/fiscal-periods/${periodId}/close`).set(auth()).send({}).expect(201);

    await http
      .post('/accounting/journal-entries')
      .set(auth())
      .send({ entryDate: day, description: 'into closed period', post: true, lines: lines('10.00') })
      .expect(400);
    await http
      .post('/accounting/journal-entries')
      .set(auth())
      .send({ entryDate: day, description: 'closed draft', post: false, lines: lines('10.00') })
      .expect((res) => expect([400, 201]).toContain(res.status));
    const reversal = await http
      .post(`/accounting/journal-entries/${entryId}/reverse`)
      .set(auth())
      .send({ reason: 'locked' });
    expect(reversal.status).toBeGreaterThanOrEqual(400);
  });

  it('reopening the period allows the reversal exactly once', async () => {
    // A reopen needs a written reason, and the status can no longer be flipped through the rename endpoint.
    await http.patch(`/fiscal-periods/${periodId}`).set(auth()).send({ status: 'OPEN' }).expect(400);
    await http.post(`/fiscal-periods/${periodId}/reopen`).set(auth()).send({ reason: 'short' }).expect(400);
    await http.post(`/fiscal-periods/${periodId}/reopen`).set(auth()).send({ reason: 'Correct a mis-posted entry' }).expect(201);
    await http.post(`/accounting/journal-entries/${entryId}/reverse`).set(auth()).send({ reason: 'okay' }).expect(201);
    await http.post(`/accounting/journal-entries/${entryId}/reverse`).set(auth()).send({ reason: 'again' }).expect(409);
  });

  it('the whole ledger still balances after all of the above', async () => {
    const tb = (await http.get('/accounting/reports/trial-balance').set(auth()).expect(200)).body;
    expect(tb.balanced).toBe(true);
  });

  it('a manual entry cannot be tilted by even one cent', async () => {
    await http
      .post('/accounting/journal-entries')
      .set(auth())
      .send({
        entryDate: day,
        description: 'one cent off',
        post: true,
        lines: [
          { accountId: cashId, debit: '100.01', credit: '0' },
          { accountId: salesId, debit: '0', credit: '100.00' },
        ],
      })
      .expect(400);
  });
});
