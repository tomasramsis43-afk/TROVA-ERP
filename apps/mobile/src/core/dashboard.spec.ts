import { CustomerPrice, Product } from './cart';
import {
  buildDayKpis, compareDays, customerCategory, dashboardAlerts, goodsValue, salesByHour, targetPercent,
} from './dashboard';
import { OutboxItem } from './outbox';
import { Receipt } from './receipts';

const product = (id: string, price: string): Product => ({
  id, code: id, barcode: null, nameAr: id, nameEn: id, baseUnitId: 'unit-1',
  retailPrice: price, wholesalePrice: price, units: [],
});

const receipt = (opId: string, kind: Receipt['kind'], total: string, date = '2026-11-27', createdAt = '2026-11-27T10:00:00Z'): Receipt => ({
  opId, kind, date, createdAt, customerId: null, customerName: null, lines: [], total,
});

const op = (opId: string, status: OutboxItem['status'], type: OutboxItem['type'] = 'SALE'): OutboxItem => ({
  opId, type, status, error: null, attempts: 0, clientCreatedAt: '2026-11-27T09:00:00Z', payload: {},
});

describe('targetPercent', () => {
  it('uses exact decimal arithmetic and clamps to 100', () => {
    expect(targetPercent('0.10', '0.30')).toBe(33.33);
    expect(targetPercent('300.00', '100.00')).toBe(100);
    expect(targetPercent('50.00', '0.00')).toBe(0);
    expect(targetPercent(null, null)).toBe(0);
  });
});

describe('compareDays', () => {
  it('computes an exact delta and a display-only percentage', () => {
    const r = compareDays(1_200_000n, 1_000_000n);
    expect(r.delta).toBe('2000.00');
    expect(r.percent).toBe(20);
    expect(r.hasBaseline).toBe(true);
    expect(compareDays(50n, 0n).hasBaseline).toBe(false);
  });
});

describe('goodsValue', () => {
  it('values van stock with approved prices and ignores bad quantities', () => {
    const products = [product('p1', '10.50'), product('p2', '2.00')];
    const prices: CustomerPrice[] = [];
    expect(goodsValue(new Map([['p1', '2'], ['p2', '1.5'], ['p3', '9']]), products, prices)).toBe('24.00');
    expect(goodsValue(new Map([['p1', 'bad']]), products, prices)).toBe('0.00');
  });
});

describe('salesByHour', () => {
  it('buckets only sales into eight three-hour windows', () => {
    const rs = [
      receipt('1', 'CASH_SALE', '10.00', '2026-11-27', '2026-11-27T01:00:00Z'),
      receipt('2', 'CREDIT_SALE', '5.00', '2026-11-27', '2026-11-27T02:00:00Z'),
      receipt('3', 'COLLECTION', '99.00', '2026-11-27', '2026-11-27T01:00:00Z'),
      receipt('4', 'CASH_SALE', '7.00', '2026-11-27', '2026-11-27T20:00:00Z'),
    ];
    const buckets = salesByHour(rs, '2026-11-27', 8);
    expect(buckets).toHaveLength(8);
    expect(buckets[0]).toBe('15.00');
    expect(buckets[6]).toBe('7.00');
  });
});

describe('dashboardAlerts', () => {
  it('derives alerts from local state only', () => {
    const alerts = dashboardAlerts([op('a', 'PENDING'), op('b', 'REJECTED')], new Map([['p1', '2']]), [{ id: 'c1', code: 'c1', nameAr: 'x', balance: '200.00', creditLimit: '100.00' }], 18);
    expect(alerts).toEqual(['REJECTED', 'PENDING_SYNC', 'LOW_STOCK', 'OVER_LIMIT', 'CLOSE_DAY']);
  });
});

describe('customerCategory', () => {
  const base = { id: 'c', code: 'c', nameAr: 'n', balance: '0', creditLimit: '100' };
  it('never invents an overdue status without a due date', () => {
    expect(customerCategory(base, true, false)).toBe('ACTIVE');
    expect(customerCategory(base, false, false)).toBe('NOT_VISITED');
    expect(customerCategory({ ...base, balance: '50' }, true, false)).toBe('DUE');
    expect(customerCategory({ ...base, balance: '101' }, true, false)).toBe('OVER_LIMIT');
    expect(customerCategory(base, false, true)).toBe('NEW');
  });
});

describe('buildDayKpis', () => {
  it('separates local pending money from confirmed daily totals', () => {
    const kpis = buildDayKpis({
      date: '2026-11-27',
      receipts: [
        receipt('1', 'CASH_SALE', '100.10'),
        receipt('2', 'CREDIT_SALE', '50.00'),
        receipt('3', 'COLLECTION', '30.05'),
        receipt('4', 'EXPENSE', '20.00'),
        receipt('5', 'CASH_SALE', '80.00', '2026-11-26'),
      ],
      customers: [{ id: 'c', code: 'c', nameAr: 'n', balance: '0', creditLimit: '100' }],
      visits: [{ customerId: 'c', outcome: 'SALE' }],
      outbox: [op('1', 'PENDING')],
      stock: new Map([['p1', '2']]),
      products: [product('p1', '10.00')],
      prices: [],
      target: '200.00',
      hour: 10,
    });
    expect(kpis.salesTotal).toBe('150.10');
    expect(kpis.netCash).toBe('110.15');
    expect(kpis.invoiceCount).toBe(2);
    expect(kpis.pendingOps).toBe(1);
    expect(kpis.visited).toBe(1);
    expect(kpis.goodsValue).toBe('20.00');
    expect(kpis.yesterdaySales).toBe('80.00');
    expect(kpis.targetPercent).toBe(75.05);
    expect(kpis.lastOperation?.type).toBe('CASH_SALE');
  });
});
