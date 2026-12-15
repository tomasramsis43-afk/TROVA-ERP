import { OutboxItem } from './outbox';

export interface Coords { latitude: number; longitude: number }

/** A usable point on Earth. (0, 0) is where a failed GPS fix usually lands, so it is not accepted. */
export function isValidCoords(lat: unknown, lng: unknown): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  return !(lat === 0 && lng === 0);
}

/** Seven decimals (about a centimetre) is the most the server stores. */
export function roundCoords(c: Coords): Coords {
  const r = (n: number) => Math.round(n * 1e7) / 1e7;
  return { latitude: r(c.latitude), longitude: r(c.longitude) };
}

/** Opens in the Google Maps app when installed, otherwise in the browser. */
export function mapsUrl(c: Coords): string {
  return `https://www.google.com/maps/search/?api=1&query=${c.latitude},${c.longitude}`;
}

/** Fallback for a customer nobody has pinned yet: search by the written address. */
export function mapsAddressUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

/** Locations recorded on this phone and still waiting for the server; the latest one wins. */
export function pendingLocations(outbox: OutboxItem[]): Map<string, Coords> {
  const out = new Map<string, Coords>();
  for (const o of outbox) {
    if (o.type !== 'CUSTOMER_LOCATION' || o.status !== 'PENDING') continue;
    const id = String(o.payload.customerId ?? '');
    const latitude = Number(o.payload.latitude);
    const longitude = Number(o.payload.longitude);
    if (id && isValidCoords(latitude, longitude)) out.set(id, { latitude, longitude });
  }
  return out;
}

/** What the phone shows for a customer: its own unsent pin first, then the one the server knows. */
export function customerPoint(
  customer: { id: string; latitude?: number | null; longitude?: number | null },
  pending: Map<string, Coords>,
): Coords | null {
  const mine = pending.get(customer.id);
  if (mine) return mine;
  return isValidCoords(customer.latitude, customer.longitude)
    ? { latitude: customer.latitude as number, longitude: customer.longitude as number }
    : null;
}
