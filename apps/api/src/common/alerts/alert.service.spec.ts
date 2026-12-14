import { RedisService } from '../../infra/redis/redis.service';
import { AlertService } from './alert.service';

describe('AlertService', () => {
  it('suppresses a repeat alert inside the cooldown window', async () => {
    const svc = new AlertService(new RedisService(null));
    process.env.ALERT_COOLDOWN_SECONDS = '60';
    const alert = { key: 'k1', severity: 'warning' as const, message: 'm' };
    expect(await svc.raise(alert)).toBe(true);
    expect(await svc.raise(alert)).toBe(false);
    delete process.env.ALERT_COOLDOWN_SECONDS;
  });

  it('respects the minimum severity threshold', async () => {
    const svc = new AlertService(new RedisService(null));
    process.env.ALERT_MIN_SEVERITY = 'critical';
    const alert = { key: 'k2', severity: 'warning' as const, message: 'm' };
    expect(await svc.raise(alert)).toBe(false);
    delete process.env.ALERT_MIN_SEVERITY;
  });
});
