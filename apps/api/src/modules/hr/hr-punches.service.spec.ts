import { parsePunchTime, workingDays } from './hr-punches.service';

describe('parsePunchTime', () => {
  it('keeps device wall-clock time as written', () => {
    expect(parsePunchTime('2026-12-01 08:03:00')?.toISOString()).toBe('2026-12-01T08:03:00.000Z');
    expect(parsePunchTime('2026-12-01T16:10')?.toISOString()).toBe('2026-12-01T16:10:00.000Z');
  });

  it('respects an explicit offset', () => {
    expect(parsePunchTime('2026-12-01T08:00:00+02:00')?.toISOString()).toBe('2026-12-01T06:00:00.000Z');
  });

  it('rejects empty and malformed values', () => {
    expect(parsePunchTime('')).toBeNull();
    expect(parsePunchTime('not a date')).toBeNull();
    expect(parsePunchTime(42)).toBeNull();
  });
});

describe('workingDays', () => {
  const day = (d: string) => new Date(`${d}T00:00:00.000Z`);

  it('skips weekend days', () => {
    // 2026-12-01 is a Tuesday; Friday (5) and Saturday (6) are the weekend.
    expect(workingDays(day('2026-12-03'), day('2026-12-07'), day('2026-12-31'), [5, 6])).toEqual(['2026-12-03', '2026-12-06', '2026-12-07']);
  });

  it('never includes today or later', () => {
    expect(workingDays(day('2026-12-01'), day('2026-12-05'), day('2026-12-03'), [5, 6])).toEqual(['2026-12-01', '2026-12-02']);
  });

  it('returns nothing for a range that is entirely in the future', () => {
    expect(workingDays(day('2026-12-10'), day('2026-12-12'), day('2026-12-02'), [5, 6])).toEqual([]);
  });
});
