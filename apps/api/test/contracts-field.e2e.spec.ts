import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { businessDayIso } from '../src/common/utils/business-day';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';

const enabled = Boolean(process.env.DATABASE_URL && process.env.SEED_ADMIN_EMAIL);
const d = enabled ? describe : describe.skip;
const uid = () => Math.random().toString(36).slice(2, 10);
// The server counts days on the business calendar (Egypt), so the tests do too.
const today = businessDayIso();
const n = (x: string | number) => Number(x);

/** Contracts on the technician's phone: in the snapshot, collected and visited offline through /sync/push. */
d('contracts in the field app (requires seeded PostgreSQL)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let admin: string;
  let tech: { id: string; token: string };
  let other: { id: string; token: string };
  let contractId: string;
  let visitId: string;
  let customerId: string;
  let filterId: string;
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  const post = (url: string, body: object, t = admin) => http.post(url).set(bearer(t)).send(body);
  const get = (url: string, t = admin) => http.get(url).set(bearer(t));
  const push = async (t: string, type: string, payload: object, opId = randomUUID()) =>
    (await post('/sync/push', { deviceId: 'phone-1', operations: [{ opId, type, clientCreatedAt: new Date().toISOString(), payload }] }, t).expect(200)).body.results[0];
  const custody = async (repId: string) => n((await get(`/representatives/${repId}`).expect(200)).body.custodyBalance);
  const newTech = async () => {
    const s = uid();
    const email = `tech-${s}@test.local`;
    const user = (await post('/users', { email, fullName: 'Tech', password: 'long-password-123', roleCodes: ['REPRESENTATIVE'] }).expect(201)).body;
    const vehicle = (await post('/vehicles', { plateNumber: `FT-${s}`, model: 'Van' }).expect(201)).body;
    const r = (await post('/representatives', { code: `FT${s}`.slice(0, 12), nameAr: 'فني', userId: user.id, vehicleId: vehicle.id }).expect(201)).body;
    const token = (await http.post('/auth/login').send({ email, password: 'long-password-123' }).expect(200)).body.accessToken as string;
    return { id: r.id as string, token };
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
    http = request(app.getHttpServer());
    admin = (await http.post('/auth/login').send({ email: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD }).expect(200)).body.accessToken;
    tech = await newTech();
    other = await newTech();
    const s = uid();
    // A customer the technician serves; the contract itself came through the company, not through this technician.
    customerId = (await post('/customers', { code: `FC-${s}`, nameAr: 'عميل صيانة', creditLimit: '100000', representativeId: tech.id }).expect(201)).body.id;
    const models = (await get('/filters/models').expect(200)).body as { id: string; stages: unknown[] }[];
    const model = models.find((m) => m.stages.length === 5)!;
    const unit = (await post('/filters/units', { customerId, filterModelId: model.id, installedAt: today }).expect(201)).body;
    filterId = unit.id;
    const c = (await post('/contracts', {
      idempotencyKey: `field-${uid()}`, kind: 'MAINTENANCE', customerId, origin: 'COMPANY', contractDate: today, months: 12,
      totalValue: '1200', customerFilterId: unit.id,
    }).expect(201)).body;
    contractId = c.id;
    visitId = c.visits[0].id;
  });

  afterAll(async () => {
    await app.close();
  });

  it("puts the customer's open contract on the technician's phone, and only on theirs", async () => {
    const snap = (await get('/sync/pull', tech.token).expect(200)).body;
    const c = snap.contracts.find((x: { id: string }) => x.id === contractId);
    expect(c).toMatchObject({ kind: 'MAINTENANCE', totalValue: '1200.00' });
    expect(c.installments).toHaveLength(12);
    expect(c.installments[0]).toMatchObject({ sequence: 1, amount: '100.00', paidAmount: '0.00' });
    expect(c.visits[0]).toMatchObject({ id: visitId, sequence: 1 });
    expect(c.visits[0].stages[0]).toMatchObject({ stageNo: 1 });
    const theirs = (await get('/sync/pull', other.token).expect(200)).body;
    expect(theirs.contracts.some((x: { id: string }) => x.id === contractId)).toBe(false);
  });

  it("lets a technician open their customers' contracts but not another technician's", async () => {
    await get(`/contracts/${contractId}`, tech.token).expect(200);
    await get(`/contracts/${contractId}`, other.token).expect(403);
    const list = (await get('/contracts?pageSize=100', other.token).expect(200)).body.items as { id: string }[];
    expect(list.some((x) => x.id === contractId)).toBe(false);
    const due = (await get(`/contracts/visits/due?until=2100-01-01`, other.token).expect(200)).body.rows as { id: string }[];
    expect(due.some((x) => x.id === visitId)).toBe(false);
  });

  it('collects an installment offline into the technician custody, exactly once', async () => {
    const before = await custody(tech.id);
    const opId = randomUUID();
    const r = await push(tech.token, 'CONTRACT_COLLECTION', { contractId, amount: '150', date: today, note: 'قسط' }, opId);
    expect(r.status).toBe('APPLIED');
    expect((await push(tech.token, 'CONTRACT_COLLECTION', { contractId, amount: '150', date: today }, opId)).status).toBe('DUPLICATE');
    expect(await custody(tech.id)).toBeCloseTo(before + 150, 2);
    const c = (await get(`/contracts/${contractId}`).expect(200)).body;
    expect(c.installments[0]).toMatchObject({ status: 'PAID', paidAmount: '100.00' });
    expect(c.installments[1]).toMatchObject({ status: 'PARTIAL', paidAmount: '50.00' });
    // More than is owed, and a contract of someone else's customer, are refused.
    expect((await push(tech.token, 'CONTRACT_COLLECTION', { contractId, amount: '5000', date: today })).status).toBe('REJECTED');
    expect((await push(other.token, 'CONTRACT_COLLECTION', { contractId, amount: '10', date: today })).status).toBe('REJECTED');
  });

  it('confirms a maintenance visit offline as the technician who did it', async () => {
    expect((await push(other.token, 'CONTRACT_VISIT', { visitId, doneAt: today })).status).toBe('REJECTED');
    const r = await push(tech.token, 'CONTRACT_VISIT', { visitId, doneAt: today, note: 'غيرت الشمعة' });
    expect(r.status).toBe('APPLIED');
    const c = (await get(`/contracts/${contractId}`).expect(200)).body;
    expect(c.visits[0]).toMatchObject({ status: 'DONE', doneAt: today });
    expect(n(c.deliveredValue)).toBeGreaterThan(0);
    const snap = (await get('/sync/pull', tech.token).expect(200)).body;
    const onPhone = snap.contracts.find((x: { id: string }) => x.id === contractId);
    expect(onPhone.visits.some((v: { id: string }) => v.id === visitId)).toBe(false);
    expect(onPhone.installments[0]).toMatchObject({ sequence: 2, paidAmount: '50.00' });
  });

  it("puts the customer's filter schedule on the phone and records a cartridge change offline, as the technician", async () => {
    const snap = (await get('/sync/pull', tech.token).expect(200)).body;
    const unit = snap.filters.find((f: { id: string }) => f.id === filterId);
    expect(unit).toMatchObject({ customerId, installedAt: today });
    expect(unit.stages).toHaveLength(5);
    // Stage 1 was changed by the visit confirmed above; stage 2 has never been changed.
    expect(unit.stages[0]).toMatchObject({ stageNo: 1, intervalMonths: 3, lastChangedAt: today });
    expect(unit.stages[1]).toMatchObject({ stageNo: 2, intervalMonths: 6, lastChangedAt: null });
    expect((await get('/sync/pull', other.token).expect(200)).body.filters.some((f: { id: string }) => f.id === filterId)).toBe(false);

    const opId = randomUUID();
    const payload = { filterId, changedAt: today, stageNos: [2, 3], note: 'غيرت الكربون' };
    expect((await push(tech.token, 'FILTER_CHANGE', payload, opId)).status).toBe('APPLIED');
    expect((await push(tech.token, 'FILTER_CHANGE', payload, opId)).status).toBe('DUPLICATE');
    const [view] = (await get(`/filters/customers/${customerId}`).expect(200)).body;
    expect(view.stages.find((x: { stageNo: number }) => x.stageNo === 2).lastChangedAt).toBe(today);
    expect(view.history.filter((h: { changedAt: string; representative: { id: string } | null }) => h.changedAt === today && h.representative?.id === tech.id).length).toBeGreaterThanOrEqual(2);
    // Another technician's customer, an unknown stage and a future day are refused.
    expect((await push(other.token, 'FILTER_CHANGE', { filterId, changedAt: today, stageNos: [1] })).status).toBe('REJECTED');
    expect((await push(tech.token, 'FILTER_CHANGE', { filterId, changedAt: today, stageNos: [9] })).status).toBe('REJECTED');
    expect((await push(tech.token, 'FILTER_CHANGE', { filterId, changedAt: '2099-01-01', stageNos: [1] })).status).toBe('REJECTED');
  });
  it("records the customer's place on the map from the phone, and shows it to the next technician", async () => {
    const opId = randomUUID();
    const spot = { customerId, latitude: 30.0444196, longitude: 31.2357116 };
    expect((await push(tech.token, 'CUSTOMER_LOCATION', spot, opId)).status).toBe('APPLIED');
    expect((await push(tech.token, 'CUSTOMER_LOCATION', spot, opId)).status).toBe('DUPLICATE');
    const onPhone = (await get('/sync/pull', tech.token).expect(200)).body.customers.find((c: { id: string }) => c.id === customerId);
    expect(onPhone).toMatchObject({ latitude: 30.0444196, longitude: 31.2357116 });
    expect((await get(`/customers/${customerId}`).expect(200)).body.locationSetAt).toBeTruthy();
    // A technician who does not serve the customer, and coordinates off the globe, are refused.
    expect((await push(other.token, 'CUSTOMER_LOCATION', { ...spot, latitude: 31 })).status).toBe('REJECTED');
    expect((await push(tech.token, 'CUSTOMER_LOCATION', { ...spot, latitude: 95 })).status).toBe('REJECTED');
    expect((await push(tech.token, 'CUSTOMER_LOCATION', { ...spot, longitude: -181 })).status).toBe('REJECTED');
    // The office can correct it, but only as a pair.
    await http.patch(`/customers/${customerId}`).set(bearer(admin)).send({ latitude: 31.2 }).expect(400);
    // Clearing both removes the pin.
    const cleared = (await http.patch(`/customers/${customerId}`).set(bearer(admin)).send({ latitude: null, longitude: null }).expect(200)).body;
    expect(cleared).toMatchObject({ latitude: null, longitude: null, locationSetAt: null });
    expect((await push(tech.token, 'CUSTOMER_LOCATION', spot)).status).toBe('APPLIED');
  });
  it('signs a device-sale contract on the phone: from the van, down payment into custody, as the technician', async () => {
    const s = uid();
    const unitId = (await post('/units', { code: `U-${s}`, nameAr: 'جهاز', nameEn: 'Unit' }).expect(201)).body.id;
    const mainId = (await post('/warehouses', { code: `W-${s}`, nameAr: 'رئيسي', nameEn: 'Main', type: 'MAIN' }).expect(201)).body.id;
    const productId = (await post('/products', { code: `D-${s}`, nameAr: 'فلتر 7 مراحل', nameEn: 'RO 7', baseUnitId: unitId, retailPrice: '6000', wholesalePrice: '5000' }).expect(201)).body.id;
    const supplierId = (await post('/suppliers', { code: `S-${s}`, nameAr: 'مورد' }).expect(201)).body.id;
    await post('/purchases/invoices', { idempotencyKey: `pur-${s}`, invoiceDate: today, supplierId, warehouseId: mainId, paymentKind: 'CREDIT', lines: [{ productId, quantity: '5', unitPrice: '3000' }] }).expect(201);
    const snap = (await get('/sync/pull', tech.token).expect(200)).body;
    const vanId = snap.representative.vanWarehouseId as string;
    await post('/inventory/transfers', { date: today, fromWarehouseId: mainId, toWarehouseId: vanId, lines: [{ productId, quantity: '2' }] }).expect(201);
    const model = (snap.filterModels as { id: string; stages: unknown[] }[]).find((m) => m.stages.length === 7)!;
    expect(model).toBeTruthy();

    const before = await custody(tech.id);
    const opId = randomUUID();
    const payload = { kind: 'DEVICE_SALE', customerId, contractDate: today, months: 4, downPayment: '1000', lines: [{ productId, quantity: '1' }], installFilterModelId: model.id };
    const r = await push(tech.token, 'CONTRACT_SIGN', payload, opId);
    expect(r.status).toBe('APPLIED');
    expect((await push(tech.token, 'CONTRACT_SIGN', payload, opId)).status).toBe('DUPLICATE');
    const c = (await get(`/contracts/${r.resultId}`).expect(200)).body;
    expect(c).toMatchObject({ kind: 'DEVICE_SALE', origin: 'TECHNICIAN', totalValue: '6000.00', downPayment: '1000.00', financedAmount: '5000.00' });
    expect(c.originRepresentative?.id ?? c.originRepresentativeId).toBe(tech.id);
    expect(c.installments).toHaveLength(4);
    expect(await custody(tech.id)).toBeCloseTo(before + 1000, 2);
    const van = (await get(`/inventory/balances?warehouseId=${vanId}&productId=${productId}`).expect(200)).body.items[0].quantity;
    expect(n(van)).toBe(1);
    // The new filter's cartridge schedule starts on the contract day, and the contract is on the phone.
    const after = (await get('/sync/pull', tech.token).expect(200)).body;
    expect(after.filters.some((f: { customerId: string; installedAt: string; stages: unknown[] }) => f.customerId === customerId && f.stages.length === 7)).toBe(true);
    expect(after.contracts.some((x: { id: string }) => x.id === r.resultId)).toBe(true);

    // A price, warehouse, account or other origin cannot be smuggled in; nor another technician's customer, nor a future date.
    expect((await push(tech.token, 'CONTRACT_SIGN', { ...payload, lines: [{ productId, quantity: '1', unitPrice: '1' }] })).status).toBe('REJECTED');
    expect((await push(tech.token, 'CONTRACT_SIGN', { ...payload, warehouseId: mainId })).status).toBe('REJECTED');
    expect((await push(tech.token, 'CONTRACT_SIGN', { ...payload, origin: 'COMPANY' })).status).toBe('REJECTED');
    expect((await push(other.token, 'CONTRACT_SIGN', payload)).status).toBe('REJECTED');
    expect((await push(tech.token, 'CONTRACT_SIGN', { ...payload, contractDate: '2099-01-01' })).status).toBe('REJECTED');

    // The contract invoice names the technician, but the day's closing pays no sales commission on it:
    // the contract's own commission was booked at signing (10% of 6000 would be 600).
    await post('/representatives/commission-rules', { basis: 'SALES', ratePercent: '10', representativeId: tech.id }).expect(201);
    const cash = await custody(tech.id);
    const closed = (await post(`/representatives/${tech.id}/close-day`, {
      date: today, declaredCash: cash.toFixed(2), counts: [{ productId, quantity: '1' }], differenceReason: 'field contract test',
    }, tech.token).expect(201)).body;
    expect(Number(closed.commissionTotal)).toBeLessThan(600);
  });

  it('signs a maintenance contract on the phone for a filter the customer already has', async () => {
    const r = await push(tech.token, 'CONTRACT_SIGN', { kind: 'MAINTENANCE', customerId, contractDate: today, months: 12, totalValue: '900', customerFilterId: filterId });
    expect(r.status).toBe('APPLIED');
    const c = (await get(`/contracts/${r.resultId}`).expect(200)).body;
    expect(c).toMatchObject({ kind: 'MAINTENANCE', origin: 'TECHNICIAN', totalValue: '900.00', downPayment: '0.00' });
    expect(c.visits.length).toBeGreaterThan(0);
    // A maintenance contract carries no invoice lines.
    expect((await push(tech.token, 'CONTRACT_SIGN', { kind: 'MAINTENANCE', customerId, contractDate: today, months: 12, totalValue: '900', customerFilterId: filterId, lines: [{ productId: randomUUID(), quantity: '1' }] })).status).toBe('REJECTED');
  });

  it('installs a filter at a served customer from the phone', async () => {
    const snap = (await get('/sync/pull', tech.token).expect(200)).body;
    const model = (snap.filterModels as { id: string; stages: unknown[] }[]).find((m) => m.stages.length === 5)!;
    const opId = randomUUID();
    const payload = { customerId, filterModelId: model.id, installedAt: today, serialNo: 'SN-123' };
    const r = await push(tech.token, 'FILTER_INSTALL', payload, opId);
    expect(r.status).toBe('APPLIED');
    expect((await push(tech.token, 'FILTER_INSTALL', payload, opId)).status).toBe('DUPLICATE');
    const units = (await get(`/filters/customers/${customerId}`).expect(200)).body as { id: string; serialNo: string | null }[];
    expect(units.find((u) => u.id === r.resultId)?.serialNo).toBe('SN-123');
    expect((await push(other.token, 'FILTER_INSTALL', payload)).status).toBe('REJECTED');
    expect((await push(tech.token, 'FILTER_INSTALL', { ...payload, installedAt: '2099-01-01' })).status).toBe('REJECTED');
  });

  it('removes a filter from a served customer on the phone, and drops it from the snapshot', async () => {
    const snap = (await get('/sync/pull', tech.token).expect(200)).body;
    const model = (snap.filterModels as { id: string; stages: unknown[] }[])[0];
    const unitId = (await push(tech.token, 'FILTER_INSTALL', { customerId, filterModelId: model.id, installedAt: today })).resultId;
    expect((await push(other.token, 'FILTER_REMOVE', { filterId: unitId })).status).toBe('REJECTED');
    const opId = randomUUID();
    expect((await push(tech.token, 'FILTER_REMOVE', { filterId: unitId }, opId)).status).toBe('APPLIED');
    expect((await push(tech.token, 'FILTER_REMOVE', { filterId: unitId }, opId)).status).toBe('DUPLICATE');
    expect((await push(tech.token, 'FILTER_REMOVE', { filterId: unitId })).status).toBe('APPLIED');
    const after = (await get('/sync/pull', tech.token).expect(200)).body.filters as { id: string }[];
    expect(after.some((f) => f.id === unitId)).toBe(false);
    expect((await push(tech.token, 'FILTER_CHANGE', { filterId: unitId, changedAt: today, stageNos: [1] })).status).toBe('REJECTED');
  });

  it('keeps the location of a customer added on the phone', async () => {
    const r = await push(tech.token, 'CUSTOMER', { nameAr: 'عميل بموقع', latitude: 30.05, longitude: 31.24 });
    expect(r.status).toBe('APPLIED');
    expect((await get(`/customers/${r.resultId}`).expect(200)).body).toMatchObject({ latitude: 30.05, longitude: 31.24 });
    expect((await push(tech.token, 'CUSTOMER', { nameAr: 'نصف موقع', latitude: 30.05 })).status).toBe('REJECTED');
  });
  it('takes the cartridges of a confirmed visit out of the technician van, at cost', async () => {
    const s = uid();
    const unitId = (await post('/units', { code: `UC-${s}`, nameAr: 'شمعة', nameEn: 'Cartridge' }).expect(201)).body.id;
    const mainId = (await post('/warehouses', { code: `WC-${s}`, nameAr: 'رئيسي', nameEn: 'Main', type: 'MAIN' }).expect(201)).body.id;
    const mk = async (code: string) => (await post('/products', { code: `${code}-${s}`, nameAr: code, nameEn: code, baseUnitId: unitId, retailPrice: '100', wholesalePrice: '80' }).expect(201)).body.id as string;
    const [sediment, carbon] = [await mk('SED'), await mk('CRB')];
    const supplierId = (await post('/suppliers', { code: `SC-${s}`, nameAr: 'مورد شمع' }).expect(201)).body.id;
    await post('/purchases/invoices', { idempotencyKey: `purc-${s}`, invoiceDate: today, supplierId, warehouseId: mainId, paymentKind: 'CREDIT', lines: [{ productId: sediment, quantity: '10', unitPrice: '20' }, { productId: carbon, quantity: '10', unitPrice: '30' }] }).expect(201);
    const model = (await post('/filters/models', { nameAr: `فلتر اختبار ${s}`, stages: [{ nameAr: 'رواسب', intervalMonths: 1, productId: sediment }, { nameAr: 'كربون', intervalMonths: 1, productId: carbon }] }).expect(201)).body;
    const unit = (await post('/filters/units', { customerId, filterModelId: model.id, installedAt: today }).expect(201)).body;
    const c = (await post('/contracts', { idempotencyKey: `cart-${s}`, kind: 'MAINTENANCE', customerId, origin: 'COMPANY', contractDate: today, months: 3, totalValue: '400', customerFilterId: unit.id }).expect(201)).body;
    const [first, second] = c.visits as { id: string; stageNos: number[] }[];
    expect(first.stageNos).toEqual([1, 2]);
    const vanId = (await get('/sync/pull', tech.token).expect(200)).body.representative.vanWarehouseId as string;
    const qty = async (wh: string, productId: string) => n((await get(`/inventory/balances?warehouseId=${wh}&productId=${productId}`).expect(200)).body.items[0]?.quantity ?? 0);

    // Nothing on the van yet: the visit cannot be confirmed from the phone until the cartridges are loaded.
    expect((await push(tech.token, 'CONTRACT_VISIT', { visitId: first.id, doneAt: today })).status).toBe('REJECTED');
    await post('/inventory/transfers', { date: today, fromWarehouseId: mainId, toWarehouseId: vanId, lines: [{ productId: sediment, quantity: '2' }, { productId: carbon, quantity: '2' }] }).expect(201);
    expect((await push(tech.token, 'CONTRACT_VISIT', { visitId: first.id, doneAt: today })).status).toBe('APPLIED');
    expect(await qty(vanId, sediment)).toBe(1);
    expect(await qty(vanId, carbon)).toBe(1);
    const done = (await get(`/contracts/${c.id}`).expect(200)).body.visits.find((v: { id: string }) => v.id === first.id);
    expect(done).toMatchObject({ status: 'DONE', stockWarehouseId: vanId });
    expect(done.costEntryId).toBeTruthy();
    const entry = (await get(`/accounting/journal-entries/${done.costEntryId}`).expect(200)).body;
    const total = (entry.lines as { debit: string }[]).reduce((a, l) => a + n(l.debit), 0);
    expect(total).toBeCloseTo(50, 2); // one sediment (20) and one carbon (30) at cost

    // The office confirms from a warehouse it chooses; a technician cannot choose one.
    expect((await post(`/contracts/visits/${second.id}/complete`, { doneAt: today, warehouseId: mainId }, tech.token)).status).toBe(403);
    await post(`/contracts/visits/${second.id}/complete`, { doneAt: today, warehouseId: mainId }).expect(201);
    expect(await qty(mainId, sediment)).toBe(7);
    const third = (await get(`/contracts/${c.id}`).expect(200)).body.visits.find((v: { status: string }) => v.status === 'PLANNED');
    if (third) {
      await post(`/contracts/visits/${third.id}/complete`, { doneAt: today, representativeId: tech.id, skipStock: true }).expect(201);
      expect(await qty(vanId, sediment)).toBe(1);
    }
  });
});
