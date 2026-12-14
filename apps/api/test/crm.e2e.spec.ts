import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';

const enabled = Boolean(process.env.DATABASE_URL && process.env.SEED_ADMIN_EMAIL);
const d = enabled ? describe : describe.skip;
const uid = () => Math.random().toString(36).slice(2, 10);

d('CRM (requires seeded PostgreSQL)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let admin: string;
  let agent: string;
  let rep: string;
  let customerId: string;
  let tag: string;
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

  async function login(role: string) {
    const email = `crm-${uid()}@test.local`;
    await http.post('/users').set(bearer(admin)).send({ email, fullName: `CRM ${role}`, password: 'long-password-123', roleCodes: [role] }).expect(201);
    return (await http.post('/auth/login').send({ email, password: 'long-password-123' }).expect(200)).body.accessToken as string;
  }

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
    http = request(app.getHttpServer());
    admin = (await http.post('/auth/login').send({ email: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD }).expect(200)).body.accessToken;
    tag = `CRM${uid()}`.toUpperCase();
    customerId = (await http.post('/customers').set(bearer(admin)).send({ code: `C-${tag}`, nameAr: `عميل ${tag}` }).expect(201)).body.id;
    agent = await login('CUSTOMER_SERVICE');
    rep = await login('REPRESENTATIVE');
  });

  afterAll(async () => {
    await app?.close();
  });

  it('is closed to anonymous callers and to roles without the permission', async () => {
    await http.get('/crm/tickets').expect(401);
    await http.get('/crm/tickets').set(bearer(rep)).expect(403);
  });

  it('runs a ticket from opening to a rated resolution', async () => {
    const ticket = (await http.post('/crm/tickets').set(bearer(agent)).send({ customerId, subject: `تأخر توصيل ${tag}`, type: 'DELIVERY', priority: 'URGENT' }).expect(201)).body;
    expect(new Date(ticket.dueAt).getTime() - new Date(ticket.createdAt).getTime()).toBeLessThanOrEqual(4 * 3_600_000 + 5_000);
    const listed = (await http.get(`/crm/tickets?status=ACTIVE&q=${tag}`).set(bearer(agent)).expect(200)).body;
    expect(listed.items.map((t: any) => t.id)).toEqual([ticket.id]);

    await http.patch(`/crm/tickets/${ticket.id}`).set(bearer(agent)).send({ status: 'RESOLVED' }).expect(400);
    await http.patch(`/crm/tickets/${ticket.id}`).set(bearer(agent)).send({ rating: 5 }).expect(400);
    const done = (await http.patch(`/crm/tickets/${ticket.id}`).set(bearer(agent)).send({ status: 'RESOLVED', resolution: 'تم التوصيل', rating: 4 }).expect(200)).body;
    expect(done.resolvedAt).toBeTruthy();
    expect((await http.get(`/crm/tickets?status=ACTIVE&q=${tag}`).set(bearer(agent)).expect(200)).body.total).toBe(0);
    const reopened = (await http.patch(`/crm/tickets/${ticket.id}`).set(bearer(agent)).send({ status: 'OPEN' }).expect(200)).body;
    expect(reopened).toMatchObject({ resolvedAt: null, rating: null });
  });

  it('completes a follow-up once and schedules the next one', async () => {
    await http.post('/crm/activities').set(bearer(agent)).send({ type: 'CALL', subject: 'بدون ارتباط', dueAt: inHours(1) }).expect(400);
    await http.post('/crm/activities').set(bearer(agent)).send({ type: 'CALL', subject: 'بدون موعد', customerId }).expect(400);
    const call = (await http.post('/crm/activities').set(bearer(agent)).send({ type: 'CALL', subject: `متابعة ${tag}`, customerId, dueAt: inHours(-1) }).expect(201)).body;
    const overdue = (await http.get(`/crm/activities?view=overdue&customerId=${customerId}`).set(bearer(agent)).expect(200)).body;
    expect(overdue.items.map((a: any) => a.id)).toContain(call.id);

    await http.post(`/crm/activities/${call.id}/complete`).set(bearer(agent)).send({ outcome: 'تم الرد', nextDueAt: inHours(48) }).expect(201);
    await http.post(`/crm/activities/${call.id}/complete`).set(bearer(agent)).send({ outcome: 'مرة ثانية' }).expect(409);
    const open = (await http.get(`/crm/activities?view=open&customerId=${customerId}`).set(bearer(agent)).expect(200)).body;
    expect(open.total).toBe(1);
  });

  it('converts a lead into a customer exactly once', async () => {
    const lead = (await http.post('/crm/leads').set(bearer(agent)).send({ name: `محل ${tag}`, phone: '01000000000', expectedValue: '1500.50' }).expect(201)).body;
    await http.patch(`/crm/leads/${lead.id}`).set(bearer(agent)).send({ stage: 'WON' }).expect(400);
    await http.patch(`/crm/leads/${lead.id}`).set(bearer(agent)).send({ stage: 'LOST' }).expect(400);
    await http.post(`/crm/leads/${lead.id}/convert`).set(bearer(agent)).send({ code: `C-${tag}` }).expect(409);
    const customer = (await http.post(`/crm/leads/${lead.id}/convert`).set(bearer(agent)).send({ code: `L-${tag}` }).expect(201)).body;
    expect(customer.nameAr).toBe(`محل ${tag}`);
    await http.post(`/crm/leads/${lead.id}/convert`).set(bearer(agent)).send({ code: `L2-${tag}` }).expect(409);
    await http.patch(`/crm/leads/${lead.id}`).set(bearer(agent)).send({ notes: 'x' }).expect(409);
  });

  it('serves the customer profile and the dashboard', async () => {
    const profile = (await http.get(`/crm/customers/${customerId}`).set(bearer(agent)).expect(200)).body;
    expect(profile.tickets.length).toBeGreaterThan(0);
    expect(profile.sales).toMatchObject({ count: 0 });
    expect(profile.customer).not.toHaveProperty('creditLimit');
    const summary = (await http.get('/crm/summary').set(bearer(agent)).expect(200)).body;
    expect(summary.openTickets).toBeGreaterThan(0);
    await http.get('/crm/inactive-customers?days=30').set(bearer(agent)).expect(200);
    await http.get('/crm/assignees').set(bearer(agent)).expect(200);
  });
});
