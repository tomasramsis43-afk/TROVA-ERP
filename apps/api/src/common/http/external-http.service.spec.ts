import { RedisService } from '../../infra/redis/redis.service';
import { OperationalSignals } from '../observability/operational-signals.service';
import { ExternalHttpService } from './external-http.service';

describe('ExternalHttpService', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('opens the circuit after repeated failures and fails fast afterwards', async () => {
    const svc = new ExternalHttpService(new RedisService(null), new OperationalSignals());
    global.fetch = jest.fn().mockRejectedValue(new Error('boom')) as any;

    process.env.EXTERNAL_CIRCUIT_FAILURES = '2';
    process.env.EXTERNAL_CIRCUIT_COOLDOWN_MS = '60000';

    // Two failures trip the breaker.
    await expect(svc.request('svc', 'https://example.test/x')).rejects.toThrow();
    await expect(svc.request('svc', 'https://example.test/x')).rejects.toThrow();

    // Third call must fail fast without hitting fetch again.
    const callsBefore = (global.fetch as jest.Mock).mock.calls.length;
    await expect(svc.request('svc', 'https://example.test/x')).rejects.toThrow(/temporarily unavailable/);
    expect((global.fetch as jest.Mock).mock.calls.length).toBe(callsBefore);

    delete process.env.EXTERNAL_CIRCUIT_FAILURES;
    delete process.env.EXTERNAL_CIRCUIT_COOLDOWN_MS;
  });

  it('retries idempotent GETs on 5xx', async () => {
    const svc = new ExternalHttpService(new RedisService(null), new OperationalSignals());
    let calls = 0;
    global.fetch = jest.fn().mockImplementation(async () => {
      calls += 1;
      if (calls === 1) return new Response('err', { status: 500 });
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as any;

    process.env.EXTERNAL_HTTP_RETRIES = '2';
    const res = await svc.request('svc2', 'https://example.test/y');
    expect(res.status).toBe(200);
    expect(calls).toBe(2);
    delete process.env.EXTERNAL_HTTP_RETRIES;
  });
});
