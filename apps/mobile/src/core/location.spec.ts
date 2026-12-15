import { customerPoint, isValidCoords, mapsUrl, pendingLocations, roundCoords } from './location';
import { OutboxItem } from './outbox';

const op = (customerId: string, latitude: number, longitude: number, status: OutboxItem['status'] = 'PENDING'): OutboxItem => ({
  opId: `${customerId}-${latitude}`, type: 'CUSTOMER_LOCATION', clientCreatedAt: '2026-12-15T10:00:00Z', status, error: null, attempts: 0,
  payload: { customerId, latitude, longitude },
});

describe('customer location', () => {
  it('accepts real coordinates and refuses nonsense and the empty 0,0 fix', () => {
    expect(isValidCoords(30.0444, 31.2357)).toBe(true);
    expect(isValidCoords(0, 0)).toBe(false);
    expect(isValidCoords(91, 10)).toBe(false);
    expect(isValidCoords(10, -181)).toBe(false);
    expect(isValidCoords(NaN, 10)).toBe(false);
    expect(isValidCoords('30', '31')).toBe(false);
    expect(isValidCoords(null, undefined)).toBe(false);
  });

  it('builds a Google Maps link from the coordinates and trims to the stored precision', () => {
    expect(mapsUrl({ latitude: 30.0444196, longitude: 31.2357116 })).toBe('https://www.google.com/maps/search/?api=1&query=30.0444196,31.2357116');
    expect(roundCoords({ latitude: 30.044419612345, longitude: 31.235711698765 })).toEqual({ latitude: 30.0444196, longitude: 31.2357117 });
  });

  it('prefers the pin recorded on this phone, latest first, and ignores sent or broken ones', () => {
    const pending = pendingLocations([op('c1', 30.1, 31.1), op('c1', 30.2, 31.2), op('c2', 30.3, 31.3, 'REJECTED'), op('c3', 0, 0)]);
    expect(pending.get('c1')).toEqual({ latitude: 30.2, longitude: 31.2 });
    expect(pending.has('c2')).toBe(false);
    expect(pending.has('c3')).toBe(false);
    expect(customerPoint({ id: 'c1', latitude: 29, longitude: 30 }, pending)).toEqual({ latitude: 30.2, longitude: 31.2 });
    expect(customerPoint({ id: 'c4', latitude: 29, longitude: 30 }, pending)).toEqual({ latitude: 29, longitude: 30 });
    expect(customerPoint({ id: 'c5', latitude: null, longitude: null }, pending)).toBeNull();
    expect(customerPoint({ id: 'c6' }, pending)).toBeNull();
  });
});
