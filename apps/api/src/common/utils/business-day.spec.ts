import { businessDayIso, businessToday } from './business-day';

describe('business day', () => {
  it('follows Cairo, not UTC, around midnight', () => {
    // 23:30 UTC on 14 Dec is already 15 Dec in Cairo (UTC+2 in winter).
    expect(businessDayIso(new Date('2026-12-14T23:30:00Z'), 'Africa/Cairo')).toBe('2026-12-15');
    expect(businessDayIso(new Date('2026-12-14T21:30:00Z'), 'Africa/Cairo')).toBe('2026-12-14');
    // Summer time (UTC+3): 21:30 UTC on 1 Jul is 00:30 on 2 Jul.
    expect(businessDayIso(new Date('2026-07-01T21:30:00Z'), 'Africa/Cairo')).toBe('2026-07-02');
  });

  it('returns the midnight-UTC date stored in date columns', () => {
    expect(businessToday(new Date('2026-12-14T23:30:00Z')).toISOString()).toBe('2026-12-15T00:00:00.000Z');
  });
});
