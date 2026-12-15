import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';

const enabled = Boolean(process.env.DATABASE_URL && process.env.SEED_ADMIN_EMAIL);
const d = enabled ? describe : describe.skip;

d('assistant (end to end, requires seeded PostgreSQL)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let token: string;
  const savedKey = process.env.GEMINI_API_KEY;
  const auth = () => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    delete process.env.GEMINI_API_KEY;
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
    http = request(app.getHttpServer());
    token = (await http.post('/auth/login').send({ email: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD }).expect(200)).body.accessToken;
  });

  afterAll(async () => {
    if (savedKey !== undefined) process.env.GEMINI_API_KEY = savedKey;
    await app.close();
  });

  it('is closed to anonymous callers', async () => {
    await http.get('/assistant/config').expect(401);
    await http.post('/assistant/chat').send({ messages: [{ role: 'user', content: 'hi' }] }).expect(401);
  });

  it('reports itself unconfigured and lists the tools the admin may use', async () => {
    const cfg = (await http.get('/assistant/config').set(auth()).expect(200)).body;
    expect(cfg.configured).toBe(false);
    expect(cfg.tools).toEqual(expect.arrayContaining(['cash_and_bank_balances', 'search_customers']));
  });

  it('answers 503 without a key and rejects malformed chats', async () => {
    await http.post('/assistant/chat').set(auth()).send({ messages: [{ role: 'user', content: 'hi' }] }).expect(503);
    await http.post('/assistant/chat').set(auth()).send({ messages: [] }).expect(400);
    await http.post('/assistant/chat').set(auth()).send({ messages: [{ role: 'system', content: 'x' }] }).expect(400);
  });
});
