import { hourIn, reminderText } from './due-reminders.service';

describe('morning reminder', () => {
  it('sums up the day, and says nothing when there is no work', () => {
    expect(reminderText({ planStops: 3, installments: 2, overdueInstallments: 1, visits: 1 })).toBe('3 عميل في خطة النهارده، 2 قسط مستحق (منهم 1 متأخر)، 1 زيارة صيانة');
    expect(reminderText({ planStops: 0, installments: 0, overdueInstallments: 0, visits: 0 })).toBeNull();
  });

  it('reads the hour on the business clock', () => {
    expect(hourIn(new Date('2026-12-15T06:30:00Z'), 'Africa/Cairo')).toBe(8);
    expect(hourIn(new Date('2026-12-15T21:30:00Z'), 'Africa/Cairo')).toBe(23);
  });
});
