import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';

const enabled = Boolean(process.env.DATABASE_URL && process.env.SEED_ADMIN_EMAIL);
const d = enabled ? describe : describe.skip;
const uid = () => Math.random().toString(36).slice(2, 10);

/** Resources with a list endpoint and a `/:id` detail endpoint, probed across organizations and roles. */
const RESOURCES = [
  '/hr/employees',
  '/hr/payroll',
  '/financial-accounts',
  '/treasury/vouchers',
  '/treasury/cheques',
  '/accounting/journal-entries',
  '/accounting/accounts',
  '/warehouses',
  '/branches',
  '/sales/invoices',
  '/purchases/invoices',
  '/users',
];

d('IDOR sweep across organizations and roles (requires seeded PostgreSQL)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let prisma: PrismaClient;
  let admin: string;
  let otherOrgAdmin: string;
  const roleTokens: Record<string, string> = {};
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  const password = 'Idor-Sweep-Password-1';
  const login = async (email: string, secret: string) =>
    (await http.post('/auth/login').send({ email, password: secret }).expect(200)).body.accessToken as string;
  const itemsOf = (body: unknown): { id: string }[] => {
    const b = body as { items?: { id: string }[] } | { id: string }[];
    return Array.isArray(b) ? b : b?.items ?? [];
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
    http = request(app.getHttpServer());
    prisma = new PrismaClient();

    admin = await login(process.env.SEED_ADMIN_EMAIL!, process.env.SEED_ADMIN_PASSWORD!);

    const s = uid();
    const org = await prisma.organization.create({
      data: { name: `IDOR org ${s}`, slug: `idor-${s}`, plan: 'FREE', status: 'ACTIVE' },
    });
    const adminRole = await prisma.role.findUniqueOrThrow({ where: { code: 'SYSTEM_ADMIN' } });
    const email = `idor-org2-${s}@test.local`;
    const user = await prisma.user.create({
      data: {
        email,
        fullName: 'IDOR org 2 admin',
        passwordHash: await bcrypt.hash(password, 10),
        organizationId: org.id,
        isActive: true,
      },
    });
    await prisma.userRole.create({ data: { userId: user.id, roleId: adminRole.id } });
    otherOrgAdmin = await login(email, password);

    // One user per limited role, in the main organization.
    for (const code of ['REPRESENTATIVE', 'WAREHOUSE_KEEPER', 'SALES_MANAGER', 'PURCHASING_MANAGER']) {
      const mail = `idor-${code.toLowerCase()}-${s}@test.local`;
      await http
        .post('/users')
        .set(bearer(admin))
        .send({ email: mail, fullName: `IDOR ${code}`, password, roleCodes: [code] })
        .expect(201);
      roleTokens[code] = await login(mail, password);
    }
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  it('another organization never sees a record by id, for every resource', async () => {
    const leaks: string[] = [];
    for (const base of RESOURCES) {
      const list = await http.get(`${base}?pageSize=5`).set(bearer(admin));
      if (list.status !== 200) continue;
      for (const row of itemsOf(list.body).slice(0, 3)) {
        const res = await http.get(`${base}/${row.id}`).set(bearer(otherOrgAdmin));
        if (res.status === 200 || res.status >= 500) leaks.push(`${base}/${row.id} -> ${res.status}`);
      }
      const theirs = await http.get(`${base}?pageSize=100`).set(bearer(otherOrgAdmin));
      const ids = new Set(itemsOf(theirs.body).map((r) => r.id));
      for (const row of itemsOf(list.body)) if (ids.has(row.id)) leaks.push(`${base} list leaks ${row.id}`);
    }
    expect(leaks).toEqual([]);
  });

  it('unknown ids are 404 (or 400/403), never 200 and never a server error', async () => {
    const bad: string[] = [];
    for (const base of RESOURCES) {
      for (const token of [admin, otherOrgAdmin]) {
        const res = await http.get(`${base}/${randomUUID()}`).set(bearer(token));
        if (![400, 403, 404].includes(res.status)) bad.push(`${base} -> ${res.status}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('limited roles cannot read finance, HR or user records by id', async () => {
    const forbidden = ['/hr/employees', '/hr/payroll', '/treasury/vouchers', '/accounting/journal-entries', '/users'];
    const bad: string[] = [];
    for (const base of forbidden) {
      const list = await http.get(`${base}?pageSize=1`).set(bearer(admin));
      const sample = itemsOf(list.body)[0];
      for (const [role, token] of Object.entries(roleTokens)) {
        if (role === 'REPRESENTATIVE' || role === 'WAREHOUSE_KEEPER') {
          const l = await http.get(base).set(bearer(token));
          if (l.status !== 403) bad.push(`${role} GET ${base} -> ${l.status}`);
          if (sample) {
            const r = await http.get(`${base}/${sample.id}`).set(bearer(token));
            if (r.status !== 403 && r.status !== 404) bad.push(`${role} GET ${base}/:id -> ${r.status}`);
          }
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('limited roles cannot write to payroll, treasury or the ledger', async () => {
    const attempts: [string, string, object][] = [
      ['post', '/hr/payroll', {}],
      ['post', '/treasury/vouchers', {}],
      ['post', '/accounting/journal-entries', {}],
      ['post', '/financial-accounts', {}],
    ];
    const bad: string[] = [];
    for (const role of ['REPRESENTATIVE', 'WAREHOUSE_KEEPER']) {
      const token = roleTokens[role];
      for (const [method, path, body] of attempts) {
        const res = await (http as unknown as Record<string, (p: string) => request.Test>)
          [method](path)
          .set(bearer(token))
          .send(body);
        if (res.status !== 403 && res.status !== 404) bad.push(`${role} ${method} ${path} -> ${res.status}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
