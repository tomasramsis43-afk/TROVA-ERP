import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';

const enabled = Boolean(process.env.DATABASE_URL && process.env.SEED_ADMIN_EMAIL);
const d = enabled ? describe : describe.skip;
const today = new Date().toISOString().slice(0, 10);
const uid = () => Math.random().toString(36).slice(2, 10);

d('goods receipts and issues (end to end, requires seeded PostgreSQL)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let token: string;
  let warehouseId: string;
  let productId: string;
  const auth = () => ({ Authorization: `Bearer ${token}` });

  async function stockQty(): Promise<number> {
    const r = await http.get(`/inventory/balances?warehouseId=${warehouseId}&productId=${productId}`).set(auth()).expect(200);
    return r.body.items.length ? Number(r.body.items[0].quantity) : 0;
  }

  const receipt = (body: Record<string, unknown>) =>
    http.post('/inventory/goods-receipts').set(auth()).send({ warehouseId, date: today, ...body });
  const issue = (body: Record<string, unknown>) =>
    http.post('/inventory/goods-issues').set(auth()).send({ warehouseId, date: today, ...body });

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

    const s = uid();
    const pieceId = (await http.post('/units').set(auth()).send({ code: `PC-${s}`, nameAr: 'قطعة', nameEn: 'Piece' }).expect(201)).body.id;
    warehouseId = (await http.post('/warehouses').set(auth()).send({ code: `G-${s}`, nameAr: 'مخزن', nameEn: 'Goods', type: 'MAIN' }).expect(201)).body.id;
    productId = (
      await http
        .post('/products')
        .set(auth())
        .send({ code: `GP-${s}`, nameAr: 'صنف', nameEn: 'Item', baseUnitId: pieceId, retailPrice: '10' })
        .expect(201)
    ).body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('refuses sources owned by purchases, sales and transfers (no double counting)', async () => {
    await receipt({ source: 'PURCHASE', lines: [{ productId, quantity: '1', unitCost: '1' }] }).expect(400);
    await issue({ source: 'SALE', lines: [{ productId, quantity: '1' }] }).expect(400);
  });

  it('moves stock only on post: draft -> approved -> posted, with a journal entry', async () => {
    const created = await receipt({ source: 'OPENING', lines: [{ productId, quantity: '10', unitCost: '5' }] }).expect(201);
    const id = created.body.document.id as string;
    expect(created.body.document.status).toBe('DRAFT');
    expect(await stockQty()).toBe(0);

    // Cannot post a draft.
    await http.post(`/inventory/goods-receipts/${id}/post`).set(auth()).expect(409);

    await http.post(`/inventory/goods-receipts/${id}/approve`).set(auth()).expect(201);
    expect(await stockQty()).toBe(0);

    const posted = await http.post(`/inventory/goods-receipts/${id}/post`).set(auth()).expect(201);
    expect(posted.body.status).toBe('POSTED');
    expect(posted.body.posting.value).toBe('50.00');
    expect(posted.body.posting.journalEntryId).toBeTruthy();
    expect(await stockQty()).toBe(10);

    // Posting twice never moves stock twice.
    await http.post(`/inventory/goods-receipts/${id}/post`).set(auth()).expect(409);
    expect(await stockQty()).toBe(10);
  });

  it('requires a unit cost for opening stock and rejects costs on issues', async () => {
    await receipt({ source: 'OPENING', lines: [{ productId, quantity: '1' }] }).expect(400);
    await issue({ source: 'DAMAGED', lines: [{ productId, quantity: '1', unitCost: '9' }] }).expect(400);
  });

  it('issues leave at average cost, and an oversized issue rolls back completely', async () => {
    const ok = await issue({ source: 'DAMAGED', note: 'broken in transit', lines: [{ productId, quantity: '4' }] }).expect(201);
    const okId = ok.body.document.id as string;
    await http.post(`/inventory/goods-issues/${okId}/approve`).set(auth()).expect(201);
    const posted = await http.post(`/inventory/goods-issues/${okId}/post`).set(auth()).expect(201);
    expect(posted.body.posting.value).toBe('20.00');
    expect(await stockQty()).toBe(6);

    const big = await issue({ source: 'INTERNAL_USE', lines: [{ productId, quantity: '100' }] }).expect(201);
    const bigId = big.body.document.id as string;
    await http.post(`/inventory/goods-issues/${bigId}/approve`).set(auth()).expect(201);
    const failed = await http.post(`/inventory/goods-issues/${bigId}/post`).set(auth());
    expect(failed.status).toBeGreaterThanOrEqual(400);
    expect(await stockQty()).toBe(6);
    const after = await http.get(`/inventory/goods-issues/${bigId}`).set(auth()).expect(200);
    expect(after.body.status).toBe('APPROVED');
  });

  it('is idempotent on create, editable only as a draft, and cancellable with a reason', async () => {
    const key = `goods-${uid()}-${uid()}`;
    const first = await issue({ source: 'SAMPLE', idempotencyKey: key, lines: [{ productId, quantity: '1' }] }).expect(201);
    const again = await issue({ source: 'SAMPLE', idempotencyKey: key, lines: [{ productId, quantity: '1' }] }).expect(201);
    expect(again.body.created).toBe(false);
    expect(again.body.document.id).toBe(first.body.document.id);
    const id = first.body.document.id as string;

    await http.put(`/inventory/goods-issues/${id}/lines`).set(auth()).send({ lines: [{ productId, quantity: '2' }] }).expect(200);
    await http.post(`/inventory/goods-issues/${id}/cancel`).set(auth()).send({ reason: 'x' }).expect(400);
    const cancelled = await http.post(`/inventory/goods-issues/${id}/cancel`).set(auth()).send({ reason: 'entered by mistake' }).expect(201);
    expect(cancelled.body.status).toBe('CANCELLED');
    await http.put(`/inventory/goods-issues/${id}/lines`).set(auth()).send({ lines: [{ productId, quantity: '3' }] }).expect(409);
    await http.post(`/inventory/goods-issues/${id}/approve`).set(auth()).expect(409);
  });
});
