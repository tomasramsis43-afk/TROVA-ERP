import { alertText, minSeverity } from './anomaly-alerts.service';

describe('anomaly alert text', () => {
  it('says nothing when there is nothing new', () => {
    expect(alertText([])).toBeNull();
  });

  it('counts high-severity mistakes and lists the worst first', () => {
    const text = alertText([
      { severity: 'MEDIUM', titleAr: 'خصم كبير', representative: null },
      { severity: 'HIGH', titleAr: 'بيع بأقل من التكلفة', representative: 'R1 أحمد' },
    ])!;
    expect(text.title).toContain('2 خطأ جديد');
    expect(text.title).toContain('1 عالي الخطورة');
    expect(text.body.split('\n')[0]).toBe('• بيع بأقل من التكلفة — R1 أحمد');
  });

  it('points to the review page when there are more than three', () => {
    const many = Array.from({ length: 5 }, () => ({ severity: 'LOW' as const, titleAr: 'عميل بدون هاتف', representative: null }));
    const text = alertText(many)!;
    expect(text.title).toBe('تنبيه: 5 خطأ جديد');
    expect(text.body).toContain('و2 غيرهم');
  });

  it('defaults to medium severity', () => {
    const previous = process.env.ANOMALY_PUSH_MIN_SEVERITY;
    delete process.env.ANOMALY_PUSH_MIN_SEVERITY;
    expect(minSeverity()).toBe('MEDIUM');
    process.env.ANOMALY_PUSH_MIN_SEVERITY = 'high';
    expect(minSeverity()).toBe('HIGH');
    if (previous === undefined) delete process.env.ANOMALY_PUSH_MIN_SEVERITY; else process.env.ANOMALY_PUSH_MIN_SEVERITY = previous;
  });
});
