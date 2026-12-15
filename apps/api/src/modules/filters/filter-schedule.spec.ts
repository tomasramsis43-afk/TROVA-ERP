import { addMonths, isoDay, stageSchedule, stageState } from './filter-schedule';

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe('filter schedule', () => {
  it('adds calendar months and clamps to the end of the month', () => {
    expect(isoDay(addMonths(d('2026-01-31'), 1))).toBe('2026-02-28');
    expect(isoDay(addMonths(d('2028-01-31'), 1))).toBe('2028-02-29');
    expect(isoDay(addMonths(d('2026-11-15'), 3))).toBe('2027-02-15');
    expect(isoDay(addMonths(d('2026-05-10'), 24))).toBe('2028-05-10');
  });

  it('classifies a due date as overdue, due soon or fine', () => {
    const today = d('2026-12-15');
    expect(stageState(d('2026-12-14'), today)).toBe('OVERDUE');
    expect(stageState(d('2026-12-15'), today)).toBe('DUE_SOON');
    expect(stageState(d('2026-12-29'), today)).toBe('DUE_SOON');
    expect(stageState(d('2026-12-30'), today)).toBe('OK');
  });

  it('counts each stage from its last change, or from the installation date', () => {
    const stages = [
      { stageNo: 2, nameAr: 'كربون', nameEn: null, intervalMonths: 6 },
      { stageNo: 1, nameAr: 'شمعة القطن', nameEn: null, intervalMonths: 3 },
      { stageNo: 3, nameAr: 'ممبرين', nameEn: null, intervalMonths: 24 },
    ];
    const rows = stageSchedule(stages, d('2026-01-10'), new Map([[1, d('2026-10-01')], [3, d('2025-01-01')]]), d('2026-12-15'));
    expect(rows.map((r) => [r.stageNo, r.dueDate, r.state, r.lastChangedAt])).toEqual([
      [1, '2027-01-01', 'OK', '2026-10-01'],
      [2, '2026-07-10', 'OVERDUE', null],
      // A change recorded before the installation date does not move the schedule back.
      [3, '2028-01-10', 'OK', '2025-01-01'],
    ]);
  });
});
