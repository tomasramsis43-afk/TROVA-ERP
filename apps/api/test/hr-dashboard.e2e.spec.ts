import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';

const enabled = Boolean(process.env.DATABASE_URL && process.env.SEED_ADMIN_EMAIL);
const d = enabled ? describe : describe.skip;

d('HR dashboard (end to end, requires seeded PostgreSQL)', () => {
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
    token = (
      await http.post('/auth/login').send({ email: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD }).expect(200)
    ).body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('requires authentication', async () => {
    await http.get('/hr/dashboard').expect(401);
  });

  it('returns consistent counts and money as a 2-decimal string', async () => {
    const r = await http.get('/hr/dashboard').set(auth()).expect(200);
    const b = r.body;
    expect(b.period).toMatch(/^\d{4}-\d{2}$/);
    expect(b.activeEmployees + b.inactiveEmployees).toBe(b.totalEmployees);
    expect(b.newEmployeesThisMonth).toBeLessThanOrEqual(b.totalEmployees);
    expect(b.employeesOnLeaveToday).toBeLessThanOrEqual(b.activeEmployees);
    expect(b.totalSalariesMonth).toMatch(/^\d+\.\d{2}$/);
    // A payroll run is either paid or unpaid, never both.
    expect(b.paidSalaries === 0 || b.unpaidSalaries === 0).toBe(true);
    for (const k of ['absentToday', 'pendingLeaveRequests', 'openAdvances', 'upcomingTerminations']) {
      expect(Number.isInteger(b[k]) && b[k] >= 0).toBe(true);
    }
  });
});
