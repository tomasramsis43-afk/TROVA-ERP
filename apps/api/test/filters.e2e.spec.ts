import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { addMonths, isoDay } from '../src/modules/filters/filter-schedule';

const enabled = Boolean(process.env.DATABASE_URL && process.env.SEED_ADMIN_EMAIL);
const d = enabled ? describe : describe.skip;
const uid = () => Math.random().toString(36).slice(2, 10);
const day = (s: string) => new Date(`${s}T00:00:00.000Z`);
const todayIso = new Date().toISOString().slice(0, 10);
const monthsAgo = (n: number) => isoDay(addMonths(day(todayIso), -n));

d('filter models and the cartridge change schedule (requires seeded PostgreSQL)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let admin: string;
  let csToken: string;
  let repToken: string;
  let customerId: string;
  let modelId: string;
  let unitId: string;
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  const login = async (email: string, password: string) =>
    (await http.post('/auth/login').send({ email, password }).expect(200)).body.accessToken as string;
  const post = (url: string, body: object, t = admin) => http.post(url).set(bearer(t)).send(body);
  const put = (url: string, body: object, t = admin) => http.put(url).set(bearer(t)).send(body);
  const get = (url: string, t = admin) => http.get(url).set(bearer(t));
  const user = async (role: string) => {
    const email = `${role.toLowerCase()}-${uid()}@test.local`;
    await post('/users', { email, fullName: role, password: 'long-password-123', roleCodes: [role] }).expect(201);
    return login(email, 'long-password-123');
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
    http = request(app.getHttpServer());
    admin = await login(process.env.SEED_ADMIN_EMAIL!, process.env.SEED_ADMIN_PASSWORD!);
    customerId = (await post('/customers', { code: `FL-${uid()}`, nameAr: 'عميل فلتر', creditLimit: '0' }).expect(201)).body.id;
    csToken = await user('CUSTOMER_SERVICE');
    repToken = await user('REPRESENTATIVE');
  });

  afterAll(async () => {
    await app.close();
  });

  it('seeds editable 5-stage and 7-stage models', async () => {
    const models = (await get('/filters/models', csToken).expect(200)).body as { nameAr: string; stages: unknown[] }[];
    expect(models.find((m) => m.nameAr === 'فلتر 5 مراحل')?.stages).toHaveLength(5);
    expect(models.find((m) => m.nameAr === 'فلتر 7 مراحل')?.stages).toHaveLength(7);
  });

  it('lets the owner set each stage interval, but not customer service', async () => {
    const body = {
      nameAr: `موديل ${uid()}`,
      stages: [
        { nameAr: 'قطن', intervalMonths: 3 },
        { nameAr: 'كربون', intervalMonths: 6 },
        { nameAr: 'ممبرين', intervalMonths: 24 },
      ],
    };
    await post('/filters/models', body, csToken).expect(403);
    await post('/filters/models', { ...body, stages: [{ nameAr: 'x', intervalMonths: 0 }] }).expect(400);
    const model = (await post('/filters/models', body).expect(201)).body;
    modelId = model.id;
    expect(model.stages.map((s: { stageNo: number; intervalMonths: number }) => [s.stageNo, s.intervalMonths])).toEqual([[1, 3], [2, 6], [3, 24]]);
  });

  it('computes when each stage of an installed filter is due', async () => {
    unitId = (await post('/filters/units', { customerId, filterModelId: modelId, installedAt: monthsAgo(4), serialNo: 'SN-1' }, csToken).expect(201)).body.id;
    const [unit] = (await get(`/filters/customers/${customerId}`, csToken).expect(200)).body;
    expect(unit.stages.map((s: { stageNo: number; dueDate: string; state: string }) => [s.stageNo, s.dueDate, s.state])).toEqual([
      [1, monthsAgo(1), 'OVERDUE'],
      [2, isoDay(addMonths(day(monthsAgo(4)), 6)), 'OK'],
      [3, isoDay(addMonths(day(monthsAgo(4)), 24)), 'OK'],
    ]);
    expect(unit.nextDue).toBe(monthsAgo(1));

    const due = (await get('/filters/due', csToken).expect(200)).body;
    const row = due.rows.find((r: { id: string }) => r.id === unitId);
    expect(row.customer.id).toBe(customerId);
    expect(row.dueStages.map((s: { stageNo: number }) => s.stageNo)).toEqual([1]);
  });

  it('records a change and moves the stage forward by its interval', async () => {
    await post(`/filters/units/${unitId}/changes`, { changedAt: todayIso, stageNos: [9] }, csToken).expect(400);
    await post(`/filters/units/${unitId}/changes`, { changedAt: monthsAgo(6), stageNos: [1] }, csToken).expect(400);
    const unit = (await post(`/filters/units/${unitId}/changes`, { changedAt: todayIso, stageNos: [1], note: 'تم التغيير' }, csToken).expect(201)).body;
    expect(unit.stages[0]).toMatchObject({ stageNo: 1, lastChangedAt: todayIso, dueDate: isoDay(addMonths(day(todayIso), 3)), state: 'OK' });
    expect(unit.history[0]).toMatchObject({ stageNo: 1, changedAt: todayIso, note: 'تم التغيير' });
    const due = (await get('/filters/due', csToken).expect(200)).body;
    expect(due.rows.some((r: { id: string }) => r.id === unitId)).toBe(false);
  });

  it('applies a changed interval to installed filters', async () => {
    const model = (await get('/filters/models?all=true').expect(200)).body.find((m: { id: string }) => m.id === modelId);
    await put(`/filters/models/${modelId}`, {
      nameAr: model.nameAr,
      stages: [{ nameAr: 'قطن', intervalMonths: 2 }, { nameAr: 'كربون', intervalMonths: 3 }, { nameAr: 'ممبرين', intervalMonths: 24 }],
    }).expect(200);
    const [unit] = (await get(`/filters/customers/${customerId}`).expect(200)).body;
    expect(unit.stages[0].dueDate).toBe(isoDay(addMonths(day(todayIso), 2)));
    expect(unit.stages[1]).toMatchObject({ dueDate: monthsAgo(1), state: 'OVERDUE' });
  });

  it('keeps a removed filter with its history and drops it from the due list', async () => {
    await http.patch(`/filters/units/${unitId}`).set(bearer(csToken)).send({ removed: true }).expect(200);
    const [unit] = (await get(`/filters/customers/${customerId}`).expect(200)).body;
    expect(unit).toMatchObject({ isActive: false, nextDue: null });
    expect(unit.history).toHaveLength(1);
    expect((await get('/filters/due?until=2100-01-01').expect(200)).body.rows.some((r: { id: string }) => r.id === unitId)).toBe(false);
    await post(`/filters/units/${unitId}/changes`, { changedAt: todayIso, stageNos: [1] }, csToken).expect(400);
  });

  it('refuses roles without the filters permission', async () => {
    await get(`/filters/customers/${customerId}`, repToken).expect(403);
    await get('/filters/due', repToken).expect(403);
  });
});
