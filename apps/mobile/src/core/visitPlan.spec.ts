import { activePlan, planStops, TodayPlan } from './visitPlan';

const plan: TodayPlan = {
  id: 'p1',
  planDate: '2026-12-14',
  notes: 'ابدأ بالصيانة',
  items: [
    { customerId: 'b', sequence: 2, purpose: 'COLLECTION', timeWindow: null, note: null },
    { customerId: 'a', sequence: 1, purpose: 'MAINTENANCE', timeWindow: '10:00-12:00', note: 'المرحلة الأولى' },
    { customerId: 'x', sequence: 3, purpose: 'SALE', timeWindow: null, note: null },
  ],
};
const customers = [{ id: 'a', nameAr: 'أ' }, { id: 'b', nameAr: 'ب' }];

describe('visit plan on the phone', () => {
  it('shows only a plan for today', () => {
    expect(activePlan(plan, '2026-12-14')).toBe(plan);
    expect(activePlan(plan, '2026-12-15')).toBeNull();
    expect(activePlan(null, '2026-12-14')).toBeNull();
    expect(activePlan({ ...plan, items: undefined as never }, '2026-12-14')).toBeNull();
  });

  it('orders stops, links customers and marks visited ones', () => {
    const r = planStops(plan, customers, [{ customerId: 'a', outcome: 'SALE' }, { customerId: 'a', outcome: 'PENDING' }]);
    expect(r.stops.map((s) => s.customerId)).toEqual(['a', 'b', 'x']);
    expect(r.stops[0].customer?.nameAr).toBe('أ');
    expect(r.stops[2].customer).toBeNull();
    expect(r.stops[0]).toMatchObject({ done: true, outcome: 'SALE' });
    expect(r.done).toBe(1);
    expect(r.total).toBe(3);
    expect(r.percent).toBe(33);
    expect(r.next?.customerId).toBe('b');
  });

  it('handles no plan and a finished plan', () => {
    expect(planStops(null, customers, [])).toEqual({ stops: [], done: 0, total: 0, percent: 0, next: null });
    const all = planStops(plan, customers, ['a', 'b', 'x'].map((customerId) => ({ customerId, outcome: 'SALE' })));
    expect(all.percent).toBe(100);
    expect(all.next).toBeNull();
  });
});
