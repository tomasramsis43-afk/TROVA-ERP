import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { businessDayIso } from '../src/common/utils/business-day';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';

const enabled = Boolean(process.env.DATABASE_URL && process.env.SEED_ADMIN_EMAIL);
const d = enabled ? describe : describe.skip;
// The server counts days on the business calendar (Egypt), so the tests do too.
const iso = (offset: number) => businessDayIso(new Date(Date.now() + offset * 86_400_000));
const today = iso(0);
const uid = () => Math.random().toString(36).slice(2, 10);

d('visit plans: customer service -> representative (requires seeded PostgreSQL)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let admin: string;
  let csToken: string;
  let repToken: string;
  let otherRepToken: string;
  let keeperToken: string;
  let repId: string;
  let planId: string;
  const customers: string[] = [];
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  const login = async (email: string, password: string) =>
    (await http.post('/auth/login').send({ email, password }).expect(200)).body.accessToken as string;
  const post = (url: string, body: object, t = admin) => http.post(url).set(bearer(t)).send(body);
  const get = (url: string, t = admin) => http.get(url).set(bearer(t));
  const user = async (role: string) => {
    const email = `${role.toLowerCase()}-${uid()}@test.local`;
    const u = (await post('/users', { email, fullName: role, password: 'long-password-123', roleCodes: [role] }).expect(201)).body;
    return { id: u.id as string, token: await login(email, 'long-password-123') };
  };
  const rep = async () => {
    const s = uid();
    const u = await user('REPRESENTATIVE');
    const vehicle = (await post('/vehicles', { plateNumber: `VP-${s}`, model: 'Van' }).expect(201)).body;
    const id = (await post('/representatives', { code: `VP${s}`.slice(0, 12), nameAr: 'فني', userId: u.id, vehicleId: vehicle.id }).expect(201)).body.id as string;
    return { id, token: u.token };
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
    http = request(app.getHttpServer());
    admin = await login(process.env.SEED_ADMIN_EMAIL!, process.env.SEED_ADMIN_PASSWORD!);
    const s = uid();
    // Customers with no route: the plan alone puts them on the representative's phone.
    for (let i = 0; i < 3; i++) {
      customers.push((await post('/customers', { code: `VP${i}-${s}`, nameAr: `عميل ${i}`, creditLimit: '0' }).expect(201)).body.id);
    }
    csToken = (await user('CUSTOMER_SERVICE')).token;
    keeperToken = (await user('WAREHOUSE_KEEPER')).token;
    const r = await rep();
    repId = r.id;
    repToken = r.token;
    otherRepToken = (await rep()).token;
  });

  afterAll(async () => {
    await app.close();
  });

  it('customer service sees the representatives and drafts a plan for today', async () => {
    const reps = (await get('/visit-plans/representatives', csToken).expect(200)).body;
    expect(reps.some((x: { id: string }) => x.id === repId)).toBe(true);
    expect(reps[0]).not.toHaveProperty('financialAccountId');
    const plan = (await post('/visit-plans', {
      planDate: today, representativeId: repId, notes: 'ابدأ بالصيانة',
      items: [
        { customerId: customers[1], purpose: 'MAINTENANCE', timeWindow: '10:00-12:00', note: 'تغيير المرحلة الأولى' },
        { customerId: customers[0], purpose: 'COLLECTION' },
      ],
    }, csToken).expect(201)).body;
    planId = plan.id;
    expect(plan.status).toBe('DRAFT');
    expect(plan.items.map((i: { customer: { id: string } }) => i.customer.id)).toEqual([customers[1], customers[0]]);
    expect(plan.items[0].sequence).toBe(1);
    expect(plan.pending).toBe(2);
  });

  it('refuses duplicates, past days, unknown customers and a second plan for the same day', async () => {
    await post('/visit-plans', { planDate: iso(1), representativeId: repId, items: [{ customerId: customers[0] }, { customerId: customers[0] }] }, csToken).expect(400);
    await post('/visit-plans', { planDate: iso(-1), representativeId: repId, items: [{ customerId: customers[0] }] }, csToken).expect(400);
    await post('/visit-plans', { planDate: iso(1), representativeId: repId, items: [{ customerId: '00000000-0000-4000-8000-000000000000' }] }, csToken).expect(400);
    await post('/visit-plans', { planDate: today, representativeId: repId, items: [{ customerId: customers[2] }] }, csToken).expect(409);
  });

  it('a draft is invisible to the representative and absent from the phone sync', async () => {
    await get(`/visit-plans/${planId}`, repToken).expect(404);
    const pull = (await get('/sync/pull', repToken).expect(200)).body;
    expect(pull.todayPlan).toBeNull();
  });

  it('editing replaces the stops; sending puts the plan and its customers on the phone', async () => {
    const edited = (await http.put(`/visit-plans/${planId}`).set(bearer(csToken)).send({
      notes: 'محدث', items: [{ customerId: customers[2], purpose: 'INSTALLATION' }, { customerId: customers[1] }],
    }).expect(200)).body;
    expect(edited.items.map((i: { customer: { id: string } }) => i.customer.id)).toEqual([customers[2], customers[1]]);
    const sent = (await post(`/visit-plans/${planId}/send`, {}, csToken).expect(201)).body;
    expect(sent.status).toBe('SENT');
    expect(sent.sentAt).toBeTruthy();

    const pull = (await get('/sync/pull', repToken).expect(200)).body;
    expect(pull.todayPlan.id).toBe(planId);
    expect(pull.todayPlan.items.map((i: { customerId: string }) => i.customerId)).toEqual([customers[2], customers[1]]);
    expect(pull.todayPlan.items[0].purpose).toBe('INSTALLATION');
    const ids = pull.customers.map((c: { id: string }) => c.id);
    expect(ids).toEqual(expect.arrayContaining([customers[2], customers[1]]));
  });

  it('the representative reads only their own plan; other roles are refused', async () => {
    expect((await get(`/visit-plans/${planId}`, repToken).expect(200)).body.id).toBe(planId);
    await get(`/visit-plans/${planId}`, otherRepToken).expect(403);
    const mine = (await get('/visit-plans', otherRepToken).expect(200)).body;
    expect(mine.some((p: { id: string }) => p.id === planId)).toBe(false);
    await get('/visit-plans', keeperToken).expect(403);
    await post('/visit-plans', { planDate: iso(1), representativeId: repId, items: [{ customerId: customers[0] }] }, repToken).expect(403);
  });

  it('a visit logged from the phone shows as done on the office plan', async () => {
    await post('/routes/visits', { customerId: customers[2], outcome: 'SALE', note: 'تم التركيب' }, repToken).expect(201);
    const plan = (await get(`/visit-plans/${planId}`, csToken).expect(200)).body;
    expect(plan.visited).toBe(1);
    expect(plan.pending).toBe(1);
    expect(plan.items[0].status).toBe('VISITED');
    expect(plan.items[0].outcome).toBe('SALE');
    expect(plan.items[0].visitNote).toBe('تم التركيب');
    const list = (await get(`/visit-plans?from=${today}&to=${today}&representativeId=${repId}`, csToken).expect(200)).body;
    expect(list).toHaveLength(1);
    expect(list[0].visited).toBe(1);
  });

  it('a representative cannot log a visit in another representative\'s name', async () => {
    await post('/routes/visits', { customerId: customers[1], outcome: 'SALE', representativeId: repId }, otherRepToken).expect(403);
  });

  it('cancelling removes the plan from the phone and allows a fresh plan for that day', async () => {
    await post(`/visit-plans/${planId}/cancel`, {}, csToken).expect(201);
    expect((await get('/sync/pull', repToken).expect(200)).body.todayPlan).toBeNull();
    await http.put(`/visit-plans/${planId}`).set(bearer(csToken)).send({ items: [{ customerId: customers[0] }] }).expect(400);
    const fresh = (await post('/visit-plans', { planDate: today, representativeId: repId, items: [{ customerId: customers[0] }] }, csToken).expect(201)).body;
    expect(fresh.status).toBe('DRAFT');
  });

  it('the customer visit report merges logged visits with planned stops and summarises them', async () => {
    const tomorrow = iso(1);
    const plan = (await post('/visit-plans', { planDate: tomorrow, representativeId: repId, items: [{ customerId: customers[2], purpose: 'MAINTENANCE', timeWindow: '10-12', note: 'تغيير المرحلة 1' }] }, csToken).expect(201)).body;
    await post(`/visit-plans/${plan.id}/send`, {}, csToken).expect(201);

    const report = (await get(`/visit-plans/customer/${customers[2]}/report`, csToken).expect(200)).body;
    expect(report.customer.id).toBe(customers[2]);
    expect(report.summary.visits).toBe(1);
    expect(report.summary.byOutcome).toEqual({ SALE: 1 });
    expect(report.summary.upcoming).toBe(1);
    expect(report.summary.lastVisit.outcome).toBe('SALE');
    expect(report.summary.nextPlanned).toMatchObject({ date: tomorrow, purpose: 'MAINTENANCE', timeWindow: '10-12' });
    expect(report.rows.map((r: { date: string; status: string }) => [r.date, r.status])).toEqual([[tomorrow, 'PENDING'], [today, 'VISITED']]);
    expect(report.rows[0].officeNote).toBe('تغيير المرحلة 1');
    expect(report.rows[1].visitNote).toBe('تم التركيب');

    const narrow = (await get(`/visit-plans/customer/${customers[2]}/report?from=${tomorrow}&to=${tomorrow}`, csToken).expect(200)).body;
    expect(narrow.rows).toHaveLength(1);
    expect(narrow.summary.visits).toBe(0);
  });

  it('exports the customer report and scopes it for representatives', async () => {
    const xlsx = await get(`/visit-plans/customer/${customers[2]}/report/export?format=xlsx&lang=ar`, csToken).expect(200);
    expect(xlsx.headers['content-type']).toContain('spreadsheetml');
    const pdf = await get(`/visit-plans/customer/${customers[2]}/report/export?format=pdf&lang=en`, csToken).expect(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
    await get(`/visit-plans/customer/${customers[2]}/report/export?format=doc`, csToken).expect(400);

    expect((await get(`/visit-plans/customer/${customers[2]}/report`, repToken).expect(200)).body.rows.length).toBe(2);
    const other = (await get(`/visit-plans/customer/${customers[2]}/report`, otherRepToken).expect(200)).body;
    expect(other.rows).toHaveLength(0);
    expect(other.summary.nextPlanned).toBeNull();
    await get(`/visit-plans/customer/${customers[2]}/report`, keeperToken).expect(403);
    await get('/visit-plans/customer/00000000-0000-4000-8000-000000000000/report', csToken).expect(404);
  });
});
