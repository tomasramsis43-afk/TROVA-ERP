import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { businessDayIso } from '../src/common/utils/business-day';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { PrismaService } from '../src/database/prisma.service';
import { DueRemindersService } from '../src/modules/notifications/due-reminders.service';
import { PushService } from '../src/modules/notifications/push.service';

const enabled = Boolean(process.env.DATABASE_URL && process.env.SEED_ADMIN_EMAIL);
const d = enabled ? describe : describe.skip;
const iso = (offset: number) => businessDayIso(new Date(Date.now() + offset * 86_400_000));
const uid = () => Math.random().toString(36).slice(2, 10);

d('push notifications to the field app (requires seeded PostgreSQL)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let push: PushService;
  let admin: string;
  let rep: { id: string; token: string };
  let other: { id: string; token: string };
  const deviceToken = `ExponentPushToken[${uid()}${uid()}]`;
  const customers: string[] = [];
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  const login = async (email: string) => (await http.post('/auth/login').send({ email, password: 'long-password-123' }).expect(200)).body.accessToken as string;
  const post = (url: string, body: object, t = admin) => http.post(url).set(bearer(t)).send(body);
  const makeRep = async () => {
    const s = uid();
    const email = `push-${s}@test.local`;
    const u = (await post('/users', { email, fullName: 'Tech', password: 'long-password-123', roleCodes: ['REPRESENTATIVE'] }).expect(201)).body;
    const vehicle = (await post('/vehicles', { plateNumber: `PN-${s}`, model: 'Van' }).expect(201)).body;
    const id = (await post('/representatives', { code: `PN${s}`.slice(0, 12), nameAr: 'فني', userId: u.id, vehicleId: vehicle.id }).expect(201)).body.id as string;
    return { id, token: await login(email) };
  };
  const sentTo = (token: string) => push.sent.filter((m) => m.to === token);

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
    http = request(app.getHttpServer());
    push = app.get(PushService);
    admin = (await http.post('/auth/login').send({ email: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD }).expect(200)).body.accessToken;
    const s = uid();
    for (let i = 0; i < 2; i++) customers.push((await post('/customers', { code: `PN${i}-${s}`, nameAr: `عميل ${i}`, creditLimit: '0' }).expect(201)).body.id);
    rep = await makeRep();
    other = await makeRep();
  });

  afterAll(async () => {
    await app.close();
  });

  it('registers the phone of the signed-in user, and refuses a malformed token or no session', async () => {
    await http.post('/push/devices').send({ token: deviceToken, platform: 'android' }).expect(401);
    await post('/push/devices', { token: 'not-a-token', platform: 'android' }, rep.token).expect(400);
    await post('/push/devices', { token: deviceToken, platform: 'android' }, rep.token).expect(204);
    // Registering again is harmless.
    await post('/push/devices', { token: deviceToken, platform: 'android' }, rep.token).expect(204);
  });

  it('notifies the technician when a plan is sent and when a sent plan changes', async () => {
    const plan = (await post('/visit-plans', { planDate: iso(1), representativeId: rep.id, items: [{ customerId: customers[0] }] }).expect(201)).body;
    expect(sentTo(deviceToken)).toHaveLength(0);
    await post(`/visit-plans/${plan.id}/send`, {}).expect(201);
    expect(sentTo(deviceToken).at(-1)).toMatchObject({ title: 'خطة زيارات جديدة', data: { target: 'today' } });
    expect(sentTo(deviceToken).at(-1)!.body).toContain('1 عميل');
    await http.put(`/visit-plans/${plan.id}`).set(bearer(admin)).send({ items: [{ customerId: customers[0] }, { customerId: customers[1] }] }).expect(200);
    expect(sentTo(deviceToken).at(-1)).toMatchObject({ title: 'خطة الزيارات اتعدلت' });
    expect(sentTo(deviceToken).at(-1)!.body).toContain('2 عميل');
  });

  it("sends the morning summary once a day, only to technicians with work", async () => {
    const reminders = app.get(DueRemindersService);
    const prisma = app.get(PrismaService);
    const day = new Date(`${iso(1)}T00:00:00.000Z`);
    expect(await reminders.counts(rep.id, null, day)).toMatchObject({ planStops: 2, installments: 0, visits: 0 });
    await prisma.pushReminderRun.deleteMany({ where: { day } });
    const before = sentTo(deviceToken).length;
    expect(await reminders.sendForDay(day)).toBeGreaterThanOrEqual(1);
    expect(sentTo(deviceToken).at(-1)).toMatchObject({ title: 'شغل النهارده', body: '2 عميل في خطة النهارده' });
    // A second run the same day sends nothing.
    expect(await reminders.sendForDay(day)).toBe(0);
    expect(sentTo(deviceToken)).toHaveLength(before + 1);
  });

  it('moves the phone to the user who signs in on it, and stops on sign-out', async () => {
    await post('/push/devices', { token: deviceToken, platform: 'android' }, other.token).expect(204);
    const plan = (await post('/visit-plans', { planDate: iso(2), representativeId: rep.id, items: [{ customerId: customers[0] }] }).expect(201)).body;
    const before = sentTo(deviceToken).length;
    await post(`/visit-plans/${plan.id}/send`, {}).expect(201);
    expect(sentTo(deviceToken)).toHaveLength(before);
    // Another user cannot remove a phone that is not theirs; its owner can.
    await post('/push/devices/remove', { token: deviceToken }, rep.token).expect(204);
    expect(await app.get(PrismaService).pushDevice.count({ where: { token: deviceToken } })).toBe(1);
    await post('/push/devices/remove', { token: deviceToken }, other.token).expect(204);
    expect(await app.get(PrismaService).pushDevice.count({ where: { token: deviceToken } })).toBe(0);
  });
});
