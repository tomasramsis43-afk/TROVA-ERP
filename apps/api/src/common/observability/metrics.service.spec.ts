import { MetricsService } from './metrics.service';

describe('MetricsService', () => {
  it('groups ids into a low-cardinality route key', () => {
    const metrics = new MetricsService();
    metrics.record('GET', '/api/v1/sales/invoices/3f3f5f6a-1111-4222-8333-444444444444?x=1', 200, 12);
    metrics.record('GET', '/api/v1/sales/invoices/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee?x=2', 404, 3);

    const snapshot = metrics.snapshot();
    expect(snapshot.total).toBe(2);
    expect(snapshot.byRoute['GET /api/v1/sales/invoices/:id 200']).toBe(1);
    expect(snapshot.byRoute['GET /api/v1/sales/invoices/:id 404']).toBe(1);
    expect(snapshot.recent[0].durationMs).toBe(12);
  });
});
