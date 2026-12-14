import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';

const enabled = Boolean(process.env.DATABASE_URL && process.env.SEED_ADMIN_EMAIL);
const d = enabled ? describe : describe.skip;
const uid = () => Math.random().toString(36).slice(2, 10);

d('security (requires seeded PostgreSQL)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let prisma: PrismaClient;
  let admin: string;
  let bruteEmail: string;
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
    http = request(app.getHttpServer());
    prisma = new PrismaClient();
    admin = (await http.post('/auth/login').send({ email: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD }).expect(200)).body.accessToken;
    bruteEmail = `brute-${uid()}@test.local`;
    await http.post('/users').set(bearer(admin)).send({ email: bruteEmail, fullName: 'Brute test', password: 'long-password-123', roleCodes: ['REPRESENTATIVE'] }).expect(201);
  });

  afterAll(async () => {
    // Lockout is now persisted, so never leave a locked account behind for other suites.
    await prisma.loginAttempt.deleteMany({ where: { email: bruteEmail } });
    await prisma.$disconnect();
    await app.close();
  });

  it('every business endpoint refuses anonymous callers', async () => {
    for (const path of ['/customers', '/products', '/sales/invoices', '/reports/dashboard', '/hr/employees', '/representatives', '/accounting/reports/trial-balance', '/sync/pull']) {
      await http.get(path).expect(401);
    }
  });

  it('rejects malformed, tampered and wrongly signed tokens', async () => {
    await http.get('/customers').set(bearer('garbage')).expect(401);
    const [h, p, s] = admin.split('.');
    const forgedPayload = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, 'base64url').toString()), roles: ['SYSTEM_ADMIN'], sub: 'someone-else' })).toString('base64url');
    await http.get('/customers').set(bearer(`${h}.${forgedPayload}.${s}`)).expect(401);
    await http.get('/customers').set(bearer(`${h}.${p}.`)).expect(401);
    const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${p}.`;
    await http.get('/customers').set(bearer(none)).expect(401);
  });

  it('refresh tokens rotate: the old one stops working, and logout revokes the session', async () => {
    const email = `sec-${uid()}@test.local`;
    await http.post('/users').set(bearer(admin)).send({ email, fullName: 'Sec', password: 'long-password-123', roleCodes: ['REPRESENTATIVE'] }).expect(201);
    const first = (await http.post('/auth/login').send({ email, password: 'long-password-123' }).expect(200)).body;
    const second = (await http.post('/auth/refresh').send({ refreshToken: first.refreshToken }).expect(200)).body;
    expect(second.refreshToken).not.toBe(first.refreshToken);
    await http.post('/auth/refresh').send({ refreshToken: first.refreshToken }).expect(401); // replay of a used token
    await http.post('/auth/logout').send({ refreshToken: second.refreshToken }).expect(204);
    await http.post('/auth/refresh').send({ refreshToken: second.refreshToken }).expect(401);
  });

  it('never returns password hashes or token hashes', async () => {
    const users = await http.get('/users').set(bearer(admin)).expect(200);
    const text = JSON.stringify(users.body);
    expect(text).not.toMatch(/passwordHash|\$2[aby]\$/);
    expect(text).not.toMatch(/tokenHash/);
  });

  it('refuses unknown fields (mass assignment) and invalid input', async () => {
    await http.post('/customers').set(bearer(admin)).send({ code: `C-${uid()}`, nameAr: 'x', isActive: false, id: 'forced-id', createdAt: '2000-01-01' }).expect(400);
    await http.post('/customers').set(bearer(admin)).send({ code: '', nameAr: '' }).expect(400);
    await http.get('/customers/not-a-uuid').set(bearer(admin)).expect(400);
  });

  it('treats search text as data: injection strings return normally and break nothing', async () => {
    for (const q of ["' OR 1=1 --", "'; DROP TABLE \"Customer\"; --", '%', '\\', '<script>alert(1)</script>']) {
      await http.get('/customers').query({ q }).set(bearer(admin)).expect(200);
    }
    await http.get('/customers').set(bearer(admin)).expect(200); // the table is still there
  });

  it('error responses do not leak stack traces or SQL', async () => {
    const r = await http.get('/customers/00000000-0000-0000-0000-000000000000').set(bearer(admin));
    expect(r.status).toBe(404);
    expect(JSON.stringify(r.body)).not.toMatch(/at .*\.ts|node_modules|prisma|SELECT /i);
  });

  it('permissions are enforced per role, not per login', async () => {
    const email = `ro-${uid()}@test.local`;
    await http.post('/users').set(bearer(admin)).send({ email, fullName: 'Rep', password: 'long-password-123', roleCodes: ['REPRESENTATIVE'] }).expect(201);
    const t = (await http.post('/auth/login').send({ email, password: 'long-password-123' }).expect(200)).body.accessToken;
    await http.post('/users').set(bearer(t)).send({ email: `x-${uid()}@test.local`, fullName: 'X', password: 'long-password-123', roleCodes: ['SYSTEM_ADMIN'] }).expect(403);
    await http.get('/hr/employees').set(bearer(t)).expect(403);
    await http.get('/accounting/reports/trial-balance').set(bearer(t)).expect(403);
  });

  it('password reset never hands the token to the caller', async () => {
    const email = `reset-${uid()}@test.local`;
    await http.post('/users').set(bearer(admin)).send({ email, fullName: 'Reset', password: 'long-password-123', roleCodes: ['REPRESENTATIVE'] }).expect(201);
    const res = await http.post('/auth/forgot-password').send({ email }).expect(200);
    expect(JSON.stringify(res.body)).not.toMatch(/token/i);
    const unknown = await http.post('/auth/forgot-password').send({ email: `nobody-${uid()}@test.local` }).expect(200);
    expect(unknown.body).toEqual(res.body);
    // A guessed token cannot reset anything.
    await http.post('/auth/reset-password').send({ token: 'x'.repeat(43), newPassword: 'another-password-123' }).expect(400);
  });

  it('a user manager cannot escalate to SYSTEM_ADMIN nor grant permissions it does not hold', async () => {
    const roleCode = `USER_MANAGER_${uid().toUpperCase()}`;
    const created = await http
      .post('/roles')
      .set(bearer(admin))
      .send({ code: roleCode, nameAr: 'مدير مستخدمين', nameEn: 'User manager', permissionCodes: ['users:view', 'users:create', 'roles:view', 'roles:create', 'roles:update'] })
      .expect(201);
    const email = `um-${uid()}@test.local`;
    await http.post('/users').set(bearer(admin)).send({ email, fullName: 'UM', password: 'long-password-123', roleCodes: [roleCode] }).expect(201);
    const t = (await http.post('/auth/login').send({ email, password: 'long-password-123' }).expect(200)).body.accessToken;

    // Handing out the system administrator role is refused.
    await http
      .post('/users')
      .set(bearer(t))
      .send({ email: `esc-${uid()}@test.local`, fullName: 'Esc', password: 'long-password-123', roleCodes: ['SYSTEM_ADMIN'] })
      .expect(403);
    // Granting permissions it does not hold is refused.
    await http
      .post('/roles')
      .set(bearer(t))
      .send({ code: `ESCALATED_${uid().toUpperCase()}`, nameAr: 'xx', nameEn: 'xx', permissionCodes: ['users:create', 'accounting:approve'] })
      .expect(403);
    // A normal account can still be created with a role it may hand out.
    await http
      .post('/users')
      .set(bearer(t))
      .send({ email: `ok-${uid()}@test.local`, fullName: 'Ok', password: 'long-password-123', roleCodes: [roleCode] })
      .expect(201);
    expect(created.body.id).toBeTruthy();
  });

  it('cannot deactivate your own account', async () => {
    const me = await http.get('/auth/me').set(bearer(admin)).expect(200);
    await http.patch(`/users/${me.body.id}/status`).set(bearer(admin)).send({ isActive: false, reason: 'self test' }).expect(403);
  });

  it('edits a user, rejects stale edits and never returns a password hash', async () => {
    const email = `edit-${uid()}@test.local`;
    const created = await http.post('/users').set(bearer(admin)).send({ email, fullName: 'Original', password: 'long-password-123', roleCodes: ['REPRESENTATIVE'] }).expect(201);
    const id = created.body.id;
    expect(JSON.stringify(created.body)).not.toMatch(/passwordHash/i);

    const fresh = await http.get(`/users/${id}`).set(bearer(admin)).expect(200);
    await http.patch(`/users/${id}`).set(bearer(admin)).send({ fullName: 'Updated', expectedUpdatedAt: fresh.body.updatedAt }).expect(200);
    await http.patch(`/users/${id}`).set(bearer(admin)).send({ fullName: 'Stale', expectedUpdatedAt: fresh.body.updatedAt }).expect(409);
  });

  it('an admin reset link works once and lets the user choose the new password', async () => {
    const email = `reset-link-${uid()}@test.local`;
    const created = await http.post('/users').set(bearer(admin)).send({ email, fullName: 'Reset link', password: 'long-password-123', roleCodes: ['REPRESENTATIVE'] }).expect(201);
    const res = await http.post(`/users/${created.body.id}/reset-password`).set(bearer(admin)).send({ reason: 'e2e reset' }).expect(201);
    expect(res.body.token).toBeTruthy();
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|tokenHash/i);

    await http.post('/auth/reset-password').send({ token: res.body.token, newPassword: 'brand-new-password-123' }).expect(200);
    const row = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(await bcrypt.compare('brand-new-password-123', row.passwordHash)).toBe(true);
    await http.post('/auth/reset-password').send({ token: res.body.token, newPassword: 'another-password-123' }).expect(400);
  });

  it('creates an account by invitation without ever sending a password', async () => {
    const email = `invite-${uid()}@test.local`;
    const res = await http.post('/users').set(bearer(admin)).send({ email, fullName: 'Invite', roleCodes: ['REPRESENTATIVE'] }).expect(201);
    expect(res.body.inviteToken).toBeTruthy();
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash/i);
    const before = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(await bcrypt.compare('anything-123', before.passwordHash)).toBe(false);
    await http.post('/auth/reset-password').send({ token: res.body.inviteToken, newPassword: 'invited-password-123' }).expect(200);
    const after = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(await bcrypt.compare('invited-password-123', after.passwordHash)).toBe(true);
  });

  it('revokes all sessions of a user', async () => {
    const email = `sessions-${uid()}@test.local`;
    const created = await http.post('/users').set(bearer(admin)).send({ email, fullName: 'Sessions', password: 'long-password-123', roleCodes: ['REPRESENTATIVE'] }).expect(201);
    const tokens = (await http.post('/auth/login').send({ email, password: 'long-password-123' }).expect(200)).body;
    const sessions = await http.get(`/users/${created.body.id}/sessions`).set(bearer(admin)).expect(200);
    expect(sessions.body.total).toBeGreaterThan(0);
    expect(JSON.stringify(sessions.body)).not.toMatch(/tokenHash/i);

    await http.delete(`/users/${created.body.id}/sessions`).set(bearer(admin)).send({ reason: 'e2e revoke' }).expect(200);
    await http.post('/auth/refresh').send({ refreshToken: tokens.refreshToken }).expect(401);
  });

  it('soft-deletes a user without losing history and restores it', async () => {
    const email = `soft-delete-${uid()}@test.local`;
    const created = await http.post('/users').set(bearer(admin)).send({ email, fullName: 'Soft delete', password: 'long-password-123', roleCodes: ['REPRESENTATIVE'] }).expect(201);
    const id = created.body.id;
    await http.delete(`/users/${id}`).set(bearer(admin)).send({ reason: 'e2e delete' }).expect(200);

    const visible = await http.get('/users').set(bearer(admin)).expect(200);
    expect(visible.body.items.some((u: { id: string }) => u.id === id)).toBe(false);
    const withDeleted = await http.get('/users').query({ includeDeleted: 'true' }).set(bearer(admin)).expect(200);
    expect(withDeleted.body.items.find((u: { id: string }) => u.id === id)?.deletedAt).toBeTruthy();
    await http.get(`/users/${id}`).set(bearer(admin)).expect(404);
    await http.post('/auth/login').send({ email, password: 'long-password-123' }).expect(401);

    await http.post(`/users/${id}/restore`).set(bearer(admin)).send({ reason: 'e2e restore' }).expect(201);
    const restored = await http.get(`/users/${id}`).set(bearer(admin)).expect(200);
    expect(restored.body.isActive).toBe(true);
    expect(restored.body.deletedAt).toBeNull();
  });

  // Uses a disposable account: lockout is persistent, so the seeded admin must never be locked.
  it('brute-force login attempts are throttled and never reveal whether the email exists', async () => {
    const unknown = await http.post('/auth/login').send({ email: `nobody-${uid()}@test.local`, password: 'whatever-123' });
    const wrong = await http.post('/auth/login').send({ email: bruteEmail, password: 'wrong-password-123' });
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body.message).toBe(wrong.body.message);
    const codes: number[] = [];
    for (let i = 0; i < 14; i++) codes.push((await http.post('/auth/login').send({ email: bruteEmail, password: `wrong-${i}-password` })).status);
    expect(codes).toContain(429);
  });

});
