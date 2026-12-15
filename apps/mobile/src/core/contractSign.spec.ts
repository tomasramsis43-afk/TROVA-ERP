import { Product } from './cart';
import { SignForm, checkSign, contractTotal, pendingSignedContracts, preview, signPayload, splitEqual } from './contractSign';
import { OutboxItem } from './outbox';

const device: Product = { id: 'p1', code: 'RO7', nameAr: 'فلتر', nameEn: null, baseUnitId: 'u', retailPrice: '6000', wholesalePrice: '5000', units: [] };
const ctx = (stock = '2') => ({
  today: '2026-12-15',
  products: new Map([[device.id, device]]),
  prices: [] as { customerId: string; productId: string; price: string }[],
  vanStock: new Map([[device.id, stock]]),
});
const form = (over: Partial<SignForm> = {}): SignForm => ({
  kind: 'DEVICE_SALE', customerId: 'c1', contractDate: '2026-12-15', months: '4', firstDueDate: '', downPayment: '1000', note: '',
  lines: [{ productId: 'p1', quantity: '1' }], installFilterModelId: 'm7', totalValue: '', customerFilterId: null, ...over,
});

describe('signing a contract on the phone', () => {
  it('splits like the server: equal piastres, the remainder on the last installment', () => {
    expect(splitEqual(100000n, 3)).toEqual([33333n, 33333n, 33334n]);
    expect(splitEqual(500000n, 4)).toEqual([125000n, 125000n, 125000n, 125000n]);
  });

  it('prices the device at the customer price and previews the installments', () => {
    const c = ctx();
    expect(contractTotal(form(), c)).toBe(600000n);
    c.prices.push({ customerId: 'c1', productId: 'p1', price: '5400' });
    expect(preview(form(), c)).toEqual({
      total: '5400.00', down: '1000.00', financed: '4400.00', installment: '1100.00', lastInstallment: '1100.00',
      firstDue: '2027-01-15', lastDue: '2027-04-15',
    });
  });

  it('refuses what the server would refuse', () => {
    expect(checkSign(form(), ctx())).toBeNull();
    expect(checkSign(form({ lines: [] }), ctx())).toBe('NO_LINES');
    expect(checkSign(form(), ctx('0'))).toBe('SHORTAGE');
    expect(checkSign(form({ months: '0' }), ctx())).toBe('BAD_MONTHS');
    expect(checkSign(form({ months: '121' }), ctx())).toBe('BAD_MONTHS');
    expect(checkSign(form({ contractDate: '2026-12-16' }), ctx())).toBe('FUTURE');
    expect(checkSign(form({ firstDueDate: '2026-12-01' }), ctx())).toBe('BAD_FIRST_DUE');
    expect(checkSign(form({ downPayment: '7000' }), ctx())).toBe('DOWN_TOO_MUCH');
    expect(checkSign(form({ downPayment: '1,000' }), ctx())).toBe('BAD_DOWN');
    expect(checkSign(form({ kind: 'MAINTENANCE', lines: [], totalValue: '900' }), ctx())).toBe('NO_FILTER');
    expect(checkSign(form({ kind: 'MAINTENANCE', lines: [], customerFilterId: 'f1', totalValue: '0', downPayment: '' }), ctx())).toBe('BAD_VALUE');
    expect(checkSign(form({ kind: 'MAINTENANCE', lines: [], customerFilterId: 'f1', totalValue: '900', downPayment: '' }), ctx())).toBeNull();
  });

  it('sends only what the server accepts, never a price, warehouse or account', () => {
    expect(signPayload(form())).toEqual({
      kind: 'DEVICE_SALE', customerId: 'c1', contractDate: '2026-12-15', months: 4, downPayment: '1000.00',
      lines: [{ productId: 'p1', quantity: '1' }], installFilterModelId: 'm7',
    });
    expect(signPayload(form({ kind: 'MAINTENANCE', customerFilterId: 'f1', totalValue: '900', downPayment: '0', lines: [] }))).toEqual({
      kind: 'MAINTENANCE', customerId: 'c1', contractDate: '2026-12-15', months: 4, totalValue: '900.00', customerFilterId: 'f1',
    });
  });

  it('lists contracts signed here and not yet accepted', () => {
    const op = (status: OutboxItem['status']): OutboxItem => ({
      opId: `o-${status}`, type: 'CONTRACT_SIGN', clientCreatedAt: '2026-12-15T10:00:00Z', status, error: null, attempts: 0,
      payload: { kind: 'MAINTENANCE', customerId: 'c1', contractDate: '2026-12-15', months: 12 },
    });
    expect(pendingSignedContracts([op('PENDING'), op('REJECTED')])).toEqual([
      { opId: 'o-PENDING', customerId: 'c1', kind: 'MAINTENANCE', contractDate: '2026-12-15', months: 12 },
    ]);
  });
});
