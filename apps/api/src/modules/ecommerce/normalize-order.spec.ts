import { normalizeOrder } from './normalize-order';

describe('normalizeOrder', () => {
  it('normalizes Shopify orders', () => {
    const order = normalizeOrder('SHOPIFY', {
      id: 9001,
      order_number: '#EG-9001',
      customer: { first_name: 'Tomas', last_name: 'Ramsis', phone: '+201000000000', email: 't@example.com' },
      total_price: '157.50',
      currency: 'EGP',
      line_items: [{ sku: 'SKU-1', title: 'Cairo', quantity: 3, price: '52.50' }],
    });
    expect(order).toMatchObject({
      remoteId: '9001',
      number: '#EG-9001',
      customerName: 'Tomas Ramsis',
      customerPhone: '+201000000000',
      customerEmail: 't@example.com',
      total: 157.5,
      currency: 'EGP',
      lines: [{ sku: 'SKU-1', name: 'Cairo', quantity: 3, price: 52.5 }],
    });
  });

  it('normalizes Salla payloads wrapped in data with amount objects', () => {
    const order = normalizeOrder('SALLA', {
      data: {
        id: 77,
        reference_id: 'SAL-77',
        customer: { name: 'عميل', mobile: '01099999999' },
        amounts: { total: { amount: '350.00', currency: 'SAR' } },
        items: [{ sku: 'X', name: 'منتج', quantity: 2, price: { amount: '175.00' } }],
      },
    });
    expect(order).toMatchObject({
      remoteId: '77',
      number: 'SAL-77',
      customerName: 'عميل',
      customerPhone: '01099999999',
      total: 350,
      currency: 'SAR',
      lines: [{ sku: 'X', name: 'منتج', quantity: 2, price: 175 }],
    });
  });

  it('normalizes Zid orders', () => {
    const order = normalizeOrder('ZID', {
      id: 'z-55',
      order_number: 'ZID-55',
      customer: { name: 'Zid Customer', mobile: '01111111111' },
      total: 120,
      products: [{ sku: 'Z1', name: 'Item', quantity: 1, price: '120' }],
    });
    expect(order).toMatchObject({
      remoteId: 'z-55',
      total: 120,
      currency: 'EGP',
      lines: [{ sku: 'Z1', quantity: 1, price: 120 }],
    });
  });

  it('returns null for unsupported platforms', () => {
    expect(normalizeOrder('UNKNOWN', { id: 1 })).toBeNull();
  });
});
