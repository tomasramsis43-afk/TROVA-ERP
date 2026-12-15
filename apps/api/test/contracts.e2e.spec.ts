import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { businessDayIso } from '../src/common/utils/business-day';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { addMonths, isoDay } from '../src/modules/filters/filter-schedule';

const enabled = Boolean(process.env.DATABASE_URL && process.env.SEED_ADMIN_EMAIL);
const d = enabled ? describe : describe.skip;
const uid = () => Math.random().toString(36).slice(2, 10);
// The server counts days on the business calendar (Egypt), so the tests do too.
const today = businessDayIso();
const day = (s: string) => new Date(`${s}T00:00:00.000Z`);
const monthsFrom = (s: string, n: number) => isoDay(addMonths(day(s), n));
const n = (x: string | number) => Number(x);

d('installment contracts (requires seeded PostgreSQL)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let admin: string;
  let repToken: string;
  let otherRepToken: string;
  let keeperToken: string;
  let customerId: string;
  let productId: string;
  let warehouseId: string;
  let boxId: string;
  let repId: string;
  let repBoxId: string;
  let deviceId: string;
  let maintenanceId: string;
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  const post = (url: string, body: object, t = admin) => http.post(url).set(bearer(t)).send(body);
  const get = (url: string, t = admin) => http.get(url).set(bearer(t));
  const login = async (email: string) => (await http.post('/auth/login').send({ email, password: 'long-password-123' }).expect(200)).body.accessToken as string;
  const balance = async (id = customerId) => n((await get(`/sales/customer-position/${id}`).expect(200)).body.balance);
  const tbBal = async (code: string) => {
    const r = ((await get('/accounting/reports/trial-balance').expect(200)).body.rows as { code: string; closingDebit: string; closingCredit: string }[]).find((x) => x.code === code);
    return r ? n(r.closingDebit) - n(r.closingCredit) : 0;
  };
  const rep = async () => {
    const s = uid();
    const email = `rep-${s}@test.local`;
    const user = (await post('/users', { email, fullName: 'Tech', password: 'long-password-123', roleCodes: ['REPRESENTATIVE'] }).expect(201)).body;
    const vehicle = (await post('/vehicles', { plateNumber: `CT-${s}`, model: 'Van' }).expect(201)).body;
    const r = (await post('/representatives', { code: `CT${s}`.slice(0, 12), nameAr: 'فني', userId: user.id, vehicleId: vehicle.id }).expect(201)).body;
    return { id: r.id as string, box: r.financialAccountId as string, token: await login(email) };
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
    http = request(app.getHttpServer());
    admin = (await http.post('/auth/login').send({ email: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD }).expect(200)).body.accessToken;
    const s = uid();
    const unitId = (await post('/units', { code: `U-${s}`, nameAr: 'جهاز', nameEn: 'Unit' }).expect(201)).body.id;
    warehouseId = (await post('/warehouses', { code: `W-${s}`, nameAr: 'رئيسي', nameEn: 'Main', type: 'MAIN' }).expect(201)).body.id;
    productId = (await post('/products', { code: `F-${s}`, nameAr: 'فلتر 7 مراحل', nameEn: 'RO 7', baseUnitId: unitId, retailPrice: '6000', wholesalePrice: '5000' }).expect(201)).body.id;
    const supplierId = (await post('/suppliers', { code: `S-${s}`, nameAr: 'مورد' }).expect(201)).body.id;
    await post('/purchases/invoices', { idempotencyKey: `pur-${uid()}`, invoiceDate: today, supplierId, warehouseId, paymentKind: 'CREDIT', lines: [{ productId, quantity: '10', unitPrice: '3500' }] }).expect(201);
    customerId = (await post('/customers', { code: `CT-${s}`, nameAr: 'عميل عقد', creditLimit: '100000' }).expect(201)).body.id;
    boxId = (await post('/financial-accounts', { code: `FC-${s}`, kind: 'CASHBOX', nameAr: 'خزينة', nameEn: 'Box', openingBalance: '0' }).expect(201)).body.id;
    const r = await rep();
    repId = r.id;
    repBoxId = r.box;
    repToken = r.token;
    otherRepToken = (await rep()).token;
    const keeperEmail = `keeper-${uid()}@test.local`;
    await post('/users', { email: keeperEmail, fullName: 'Keeper', password: 'long-password-123', roleCodes: ['WAREHOUSE_KEEPER'] }).expect(201);
    keeperToken = await login(keeperEmail);
  });

  afterAll(async () => {
    await app.close();
  });

  it('signs a device sale on installments: one credit invoice, equal installments, commission at signing', async () => {
    const deferredBefore = await tbBal('28');
    const models = (await get('/filters/models').expect(200)).body as { id: string; nameAr: string }[];
    const seven = models.find((m) => m.nameAr === 'فلتر 7 مراحل')!;
    const body = {
      idempotencyKey: `ct-${uid()}`, kind: 'DEVICE_SALE', customerId, origin: 'TECHNICIAN', originRepresentativeId: repId,
      contractDate: today, months: 3, downPayment: '1000', downPaymentAccountId: boxId, commissionRate: '5',
      warehouseId, lines: [{ productId, quantity: '1', unitPrice: '6000' }], applyVat: false, installFilterModelId: seven.id,
    };
    await post('/contracts', { ...body, origin: 'COMPANY' }).expect(400);
    await post('/contracts', body, keeperToken).expect(403);
    const c = (await post('/contracts', body).expect(201)).body;
    deviceId = c.id;
    expect(c).toMatchObject({ kind: 'DEVICE_SALE', status: 'ACTIVE', totalValue: '6000.00', downPayment: '1000.00', financedAmount: '5000.00', commissionAmount: '300.00', paid: '1000.00', unpaid: '5000.00' });
    expect(c.installments.map((i: { amount: string; dueDate: string }) => [i.amount, i.dueDate])).toEqual([
      ['1666.66', monthsFrom(today, 1)], ['1666.66', monthsFrom(today, 2)], ['1666.68', monthsFrom(today, 3)],
    ]);
    expect(c.salesInvoiceId).toBeTruthy();
    // Retrying the same request returns the same contract and posts nothing new.
    expect((await post('/contracts', body).expect(201)).body.id).toBe(deviceId);
    expect(await balance()).toBeCloseTo(5000, 2);
    expect(await tbBal('28')).toBeCloseTo(deferredBefore, 2);
    // The installed filter now has a cartridge schedule from the contract date.
    const [unit] = (await get(`/filters/customers/${customerId}`).expect(200)).body;
    expect(unit).toMatchObject({ installedAt: today, model: { id: seven.id } });
    const commissions = (await get(`/representatives/${repId}/commissions`).expect(200)).body;
    expect((commissions.items ?? commissions).some((e: { sourceKey: string; amount: string }) => e.sourceKey === `CONTRACT:${deviceId}` && n(e.amount) === 300)).toBe(true);
  });

  it('collects in the field and at the office, first due first, and refuses overpayment', async () => {
    await post(`/contracts/${deviceId}/collect`, { idempotencyKey: `col-${uid()}`, date: today, amount: '5000.01', financialAccountId: boxId }).expect(400);
    await post(`/contracts/${deviceId}/collect`, { idempotencyKey: `col-${uid()}`, date: today, amount: '100', financialAccountId: boxId }, otherRepToken).expect(403);
    const key = `col-${uid()}`;
    let c = (await post(`/contracts/${deviceId}/collect`, { idempotencyKey: key, date: today, amount: '2000', financialAccountId: repBoxId, representativeId: repId }, repToken).expect(201)).body;
    expect(c.installments.map((i: { status: string; paidAmount: string }) => [i.status, i.paidAmount])).toEqual([['PAID', '1666.66'], ['PARTIAL', '333.34'], ['PENDING', '0.00']]);
    // The same key again collects nothing more.
    c = (await post(`/contracts/${deviceId}/collect`, { idempotencyKey: key, date: today, amount: '2000', financialAccountId: repBoxId, representativeId: repId }, repToken).expect(201)).body;
    expect(c.unpaid).toBe('3000.00');
    expect(await balance()).toBeCloseTo(3000, 2);
    const due = (await get(`/contracts/installments/due?until=${monthsFrom(today, 2)}`).expect(200)).body.rows.filter((r: { contract: { id: string } }) => r.contract.id === deviceId);
    expect(due.map((r: { sequence: number; open: string }) => [r.sequence, r.open])).toEqual([[2, '1333.32']]);
    expect((await get('/contracts', otherRepToken).expect(200)).body.items.some((x: { id: string }) => x.id === deviceId)).toBe(false);
    expect((await get('/contracts', repToken).expect(200)).body.items.some((x: { id: string }) => x.id === deviceId)).toBe(true);
    await get(`/contracts/${deviceId}`, otherRepToken).expect(403);
  });

  it('reschedules: an edited amount moves to the later installments, and re-spread keeps the total', async () => {
    let c = (await get(`/contracts/${deviceId}`).expect(200)).body;
    const third = c.installments[2];
    await http.patch(`/contracts/installments/${third.id}`).set(bearer(admin)).send({ amount: '1000', reason: 'طلب العميل' }).expect(400);
    await http.patch(`/contracts/installments/${c.installments[1].id}`).set(bearer(admin)).send({ amount: '1000', reason: 'partial' }).expect(400);
    await http.patch(`/contracts/installments/${third.id}`).set(bearer(admin)).send({ dueDate: monthsFrom(today, 4) }).expect(400);
    c = (await http.patch(`/contracts/installments/${third.id}`).set(bearer(admin)).send({ dueDate: monthsFrom(today, 4), reason: 'تأجيل شهر' }).expect(200)).body;
    expect(c.installments[2]).toMatchObject({ dueDate: monthsFrom(today, 4), isAdjusted: true });
    c = (await post(`/contracts/${deviceId}/respread`, { months: 4, reason: 'ظروف العميل' }).expect(201)).body;
    const live = c.installments.filter((i: { status: string }) => i.status !== 'CANCELLED');
    expect(live.reduce((a: number, i: { amount: string }) => a + n(i.amount), 0)).toBeCloseTo(5000, 2);
    expect(live.filter((i: { status: string }) => i.status === 'PENDING').map((i: { amount: string }) => i.amount)).toEqual(['750.00', '750.00', '750.00', '750.00']);
    expect(c.unpaid).toBe('3000.00');
    expect(await balance()).toBeCloseTo(3000, 2);
  });

  it('marks a contract as defaulted and back, and keeps it on the due list', async () => {
    await post(`/contracts/${deviceId}/default`, { defaulted: true, reason: 'متوقف عن الدفع' }, repToken).expect(403);
    await post(`/contracts/${deviceId}/default`, { defaulted: true }).expect(400);
    let c = (await post(`/contracts/${deviceId}/default`, { defaulted: true, reason: 'متوقف عن الدفع' }).expect(201)).body;
    expect(c.status).toBe('DEFAULTED');
    // Marking it again changes nothing.
    expect((await post(`/contracts/${deviceId}/default`, { defaulted: true, reason: 'متوقف عن الدفع' }).expect(201)).body.status).toBe('DEFAULTED');
    // It stays on the due list, so it can still be collected.
    const due = (await get(`/contracts/installments/due?until=${monthsFrom(today, 12)}`).expect(200)).body.rows;
    expect(due.some((r: { contract: { id: string } }) => r.contract.id === deviceId)).toBe(true);
    c = (await post(`/contracts/${deviceId}/default`, { defaulted: false, reason: 'رجع يدفع' }).expect(201)).body;
    expect(c.status).toBe('ACTIVE');
  });

  it('signs a maintenance contract: receivable against deferred revenue, visits from the cartridge schedule', async () => {
    const deferredBefore = await tbBal('28');
    const [unit] = (await get(`/filters/customers/${customerId}`).expect(200)).body;
    const body = {
      idempotencyKey: `mt-${uid()}`, kind: 'MAINTENANCE', customerId, origin: 'COMPANY', contractDate: today, months: 12,
      totalValue: '1200', downPayment: '200', downPaymentAccountId: boxId, customerFilterId: unit.id,
    };
    const c = (await post('/contracts', body).expect(201)).body;
    maintenanceId = c.id;
    expect(c).toMatchObject({ kind: 'MAINTENANCE', financedAmount: '1000.00', paid: '200.00', unpaid: '1000.00', deliveredValue: '0.00' });
    expect(c.installments).toHaveLength(12);
    // Stage 1 (every 3 months from the installation today) falls due 4 times in 12 months: months 3, 6, 9 and 12 is outside.
    expect(c.visits.map((v: { plannedDate: string }) => v.plannedDate)).toEqual([monthsFrom(today, 3), monthsFrom(today, 6), monthsFrom(today, 9)]);
    expect(c.visits.reduce((a: number, v: { allocatedValue: string }) => a + n(v.allocatedValue), 0)).toBeCloseTo(1200, 2);
    expect(await tbBal('28')).toBeCloseTo(deferredBefore - 1200, 2);
    expect(await balance()).toBeCloseTo(3000 + 1000, 2);
  });

  it('completing a visit moves its value from deferred revenue to sales and records the cartridge change', async () => {
    const deferredBefore = await tbBal('28');
    const c = (await get(`/contracts/${maintenanceId}`).expect(200)).body;
    const visit = c.visits[0];
    await post(`/contracts/visits/${visit.id}/complete`, { doneAt: monthsFrom(today, 1) }).expect(400);
    const done = (await post(`/contracts/visits/${visit.id}/complete`, { doneAt: today, representativeId: repId }).expect(201)).body;
    expect(done.visits[0]).toMatchObject({ status: 'DONE', doneAt: today });
    expect(n(done.deliveredValue)).toBeCloseTo(n(visit.allocatedValue), 2);
    expect(await tbBal('28')).toBeCloseTo(deferredBefore + n(visit.allocatedValue), 2);
    await post(`/contracts/visits/${visit.id}/complete`, { doneAt: today }).expect(400);
    const [unit] = (await get(`/filters/customers/${customerId}`).expect(200)).body;
    expect(unit.history.some((h: { changedAt: string }) => h.changedAt === today)).toBe(true);
    // The customer's balance is unchanged by a visit.
    expect(await balance()).toBeCloseTo(4000, 2);
  });

  it('closes the contract once everything is paid', async () => {
    const c = (await post(`/contracts/${maintenanceId}/collect`, { idempotencyKey: `col-${uid()}`, date: today, amount: '1000', financialAccountId: boxId }).expect(201)).body;
    expect(c).toMatchObject({ status: 'COMPLETED', unpaid: '0.00' });
    expect(await balance()).toBeCloseTo(3000, 2);
  });

  describe('early termination with the usual options', () => {
    const sign = async (extra: object = {}) =>
      (await post('/contracts', {
        idempotencyKey: `tm-${uid()}`, kind: 'DEVICE_SALE', customerId, origin: 'TECHNICIAN', originRepresentativeId: repId,
        contractDate: today, months: 3, downPayment: '1000', downPaymentAccountId: boxId, commissionRate: '5',
        warehouseId, lines: [{ productId, quantity: '1', unitPrice: '6000' }], applyVat: false, ...extra,
      }).expect(201)).body;

    it('device returned: refunds what was paid minus the fee, cancels the rest, reverses 90% of the commission', async () => {
      const start = await balance();
      const c = await sign();
      await post(`/contracts/${c.id}/collect`, { idempotencyKey: `col-${uid()}`, date: today, amount: '1000', financialAccountId: boxId }).expect(201);
      const preview = (await post(`/contracts/${c.id}/terminate/preview`, {}).expect(201)).body;
      expect(preview).toMatchObject({ deviceReturned: true, refundPolicy: 'PARTIAL', unpaidPolicy: 'CANCEL', paid: '2000.00', deduction: '600.00', refund: '1400.00', cancelled: '4000.00', commissionReversed: '270.00' });
      const accountantEmail = `acc-${uid()}@test.local`;
      await post('/users', { email: accountantEmail, fullName: 'Acc', password: 'long-password-123', roleCodes: ['ACCOUNTANT'] }).expect(201);
      await post(`/contracts/${c.id}/terminate`, { reason: 'العميل رجّع الجهاز', refundAccountId: boxId }, await login(accountantEmail)).expect(403);
      await post(`/contracts/${c.id}/terminate`, { reason: 'العميل رجّع الجهاز' }).expect(400);
      const done = (await post(`/contracts/${c.id}/terminate`, { reason: 'العميل رجّع الجهاز', refundAccountId: boxId }).expect(201)).body;
      expect(done.status).toBe('CANCELLED');
      expect(done.termination).toMatchObject({ refundAmount: '1400.00', deduction: '600.00', cancelledAmount: '4000.00', commissionReversed: '270.00', deviceReturned: true });
      expect(done.termination.returnInvoiceId).toBeTruthy();
      expect(done.installments.every((i: { status: string }) => i.status === 'PAID' || i.status === 'CANCELLED')).toBe(true);
      // The customer owes nothing and is owed nothing on this contract.
      expect(await balance()).toBeCloseTo(start, 2);
      const entries = (await get(`/representatives/${repId}/commissions?pageSize=100`).expect(200)).body.items as { sourceKey: string; amount: string }[];
      const net = entries.filter((e) => e.sourceKey.endsWith(c.id)).reduce((a, e) => a + n(e.amount), 0);
      expect(net).toBeCloseTo(30, 2);
      // Terminating twice changes nothing.
      expect((await post(`/contracts/${c.id}/terminate`, { reason: 'again', refundAccountId: boxId }).expect(201)).body.termination.id).toBe(done.termination.id);
    });

    it('device kept: nothing refunded, the balance stays owed and can still be collected', async () => {
      const start = await balance();
      const c = await sign({ commissionRate: '0' });
      const preview = (await post(`/contracts/${c.id}/terminate/preview`, { deviceReturned: false }).expect(201)).body;
      expect(preview).toMatchObject({ refund: '0.00', keptAsDebt: '5000.00', unpaidPolicy: 'KEEP_AS_DEBT' });
      const done = (await post(`/contracts/${c.id}/terminate`, { deviceReturned: false, reason: 'توقف عن الدفع' }).expect(201)).body;
      expect(done.status).toBe('DEFAULTED');
      expect(await balance()).toBeCloseTo(start + 5000, 2);
      const after = (await post(`/contracts/${c.id}/collect`, { idempotencyKey: `col-${uid()}`, date: today, amount: '500', financialAccountId: boxId }).expect(201)).body;
      expect(after.unpaid).toBe('4500.00');
      // Writing off what is left: the debt leaves the customer's balance.
      const other = await sign({ commissionRate: '0' });
      const w = (await post(`/contracts/${other.id}/terminate`, { deviceReturned: false, unpaidPolicy: 'WRITE_OFF', reason: 'تعذر التحصيل' }).expect(201)).body;
      expect(w.termination.writtenOffAmount).toBe('5000.00');
      expect(await balance()).toBeCloseTo(start + 4500, 2);
    });

    it('maintenance: keeps the visits done and the fee, refunds the rest, and clears the deferred revenue', async () => {
      const deferredBefore = await tbBal('28');
      const start = await balance();
      const [unit] = (await get(`/filters/customers/${customerId}`).expect(200)).body;
      const c = (await post('/contracts', {
        idempotencyKey: `tm-${uid()}`, kind: 'MAINTENANCE', customerId, origin: 'COMPANY', contractDate: today, months: 12,
        totalValue: '1200', downPayment: '200', downPaymentAccountId: boxId, customerFilterId: unit.id,
      }).expect(201)).body;
      await post(`/contracts/visits/${c.visits[0].id}/complete`, { doneAt: today }).expect(201);
      await post(`/contracts/${c.id}/collect`, { idempotencyKey: `col-${uid()}`, date: today, amount: '300', financialAccountId: boxId }).expect(201);
      const preview = (await post(`/contracts/${c.id}/terminate/preview`, {}).expect(201)).body;
      const delivered = n(c.visits[0].allocatedValue);
      expect(n(preview.deduction)).toBeCloseTo(Math.min(500, delivered + 120), 2);
      const done = (await post(`/contracts/${c.id}/terminate`, { reason: 'العميل لغى العقد', refundAccountId: boxId }).expect(201)).body;
      expect(done.status).toBe('CANCELLED');
      expect(done.visits.filter((v: { status: string }) => v.status === 'PLANNED')).toHaveLength(0);
      expect(await balance()).toBeCloseTo(start, 2);
      expect(await tbBal('28')).toBeCloseTo(deferredBefore, 2);
    });
  });
});
