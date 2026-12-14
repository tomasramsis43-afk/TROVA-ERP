import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Alert, AlertService } from './alert.service';
import { OperationalSignals } from '../observability/operational-signals.service';
import { RedisService } from '../../infra/redis/redis.service';
import { PrismaService } from '../../database/prisma.service';

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function ratio(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 1 ? parsed : fallback;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * Periodically turns the in-process operational signals into alerts:
 * database/Redis readiness, HTTP 5xx rate, rate-limit pressure, background-job errors,
 * external-provider failures and open circuit breakers.
 *
 * It never runs inside a request, so a slow check cannot affect latency; it never throws,
 * so a broken heuristic cannot crash the API; and it de-duplicates through AlertService.
 */
@Injectable()
export class AlertEvaluatorService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('AlertEvaluator');
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private lastRunAt: string | null = null;
  private lastError: string | null = null;
  private active = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly signals: OperationalSignals,
    private readonly alerts: AlertService,
  ) {}

  onModuleInit(): void {
    if (process.env.ALERT_EVALUATOR_ENABLED === 'false') return;
    const interval = positiveInt(process.env.ALERT_EVALUATE_INTERVAL_MS, 60_000);
    this.timer = setInterval(() => void this.evaluate(), interval);
    this.timer.unref();
    // Give the pool/Redis a moment to connect before the first check.
    const first = setTimeout(() => void this.evaluate(), Math.min(interval, 5_000));
    first.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  snapshot() {
    return {
      enabled: process.env.ALERT_EVALUATOR_ENABLED !== 'false',
      running: this.running,
      lastRunAt: this.lastRunAt,
      lastError: this.lastError,
      activeAlerts: [...this.active].sort(),
      windowSeconds: this.windowSeconds(),
      thresholds: {
        minRequests: this.minRequests(),
        http5xxRate: this.http5xxRate(),
        rateLimitedCount: this.rateLimitedCount(),
        externalFailures: this.externalFailureCount(),
      },
    };
  }

  async evaluate(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const firing: Alert[] = [];
      const window = this.windowSeconds();

      const db = await this.checkDatabase();
      if (!db.ok) {
        firing.push({
          key: 'db_unreachable',
          severity: 'critical',
          message: 'Database readiness check failed',
          details: { error: db.error },
        });
      }

      if (this.redis.configured && this.redis.state !== 'up') {
        firing.push({
          key: 'redis_down',
          severity: 'warning',
          message: 'Redis is configured but unreachable; rate limits, cache, circuits and alert de-duplication are running in memory',
          details: { state: this.redis.state },
        });
      }

      const http = this.signals.httpStats(window);
      if (http.total >= this.minRequests() && http.rate5xx >= this.http5xxRate()) {
        firing.push({
          key: 'http_5xx_rate',
          severity: 'critical',
          message: `HTTP 5xx rate is ${(http.rate5xx * 100).toFixed(1)}% over the last ${window}s`,
          details: { total: http.total, errors5xx: http.errors5xx, rate: Number(http.rate5xx.toFixed(4)) },
        });
      }

      const rateLimited = this.signals.rateLimitedCount(window);
      if (rateLimited >= this.rateLimitedCount()) {
        firing.push({
          key: 'rate_limit_pressure',
          severity: 'warning',
          message: `${rateLimited} requests were rate limited in the last ${window}s`,
          details: { count: rateLimited },
        });
      }

      const background = this.signals.backgroundErrorCount(window);
      if (background > 0) {
        firing.push({
          key: 'background_errors',
          severity: 'warning',
          message: `${background} background-job errors in the last ${window}s`,
          details: { count: background },
        });
      }

      const external = this.signals.externalFailureCount(window);
      if (external >= this.externalFailureCount()) {
        firing.push({
          key: 'external_provider_failures',
          severity: 'warning',
          message: `${external} external-provider calls failed in the last ${window}s`,
          details: { count: external, byService: this.signals.snapshot().externalFailuresByService },
        });
      }

      const open = this.signals.openCircuitNames();
      if (open.length > 0) {
        firing.push({
          key: 'circuit_open',
          severity: 'warning',
          message: `Circuit breaker open for: ${open.join(', ')}`,
          details: { services: open },
        });
      }

      const previous = this.active;
      this.active = new Set(firing.map((a) => a.key));
      for (const key of previous) {
        if (!this.active.has(key)) this.logger.log(JSON.stringify({ event: 'alert_recovered', key }));
      }
      for (const alert of firing) await this.alerts.raise(alert);
      this.lastRunAt = new Date().toISOString();
      this.lastError = null;
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error);
      this.logger.warn(JSON.stringify({ event: 'alert_evaluation_failed', message: this.lastError }));
    } finally {
      this.running = false;
    }
  }

  private async checkDatabase(): Promise<{ ok: boolean; error?: string }> {
    try {
      await withTimeout(this.prisma.$queryRaw`SELECT 1`, positiveInt(process.env.ALERT_DB_TIMEOUT_MS, 5_000));
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message.slice(0, 200) : String(error).slice(0, 200) };
    }
  }

  private windowSeconds(): number {
    return positiveInt(process.env.ALERT_WINDOW_SECONDS, 300);
  }

  private minRequests(): number {
    return positiveInt(process.env.ALERT_MIN_REQUESTS, 50);
  }

  private http5xxRate(): number {
    return ratio(process.env.ALERT_5XX_RATE, 0.05);
  }

  private rateLimitedCount(): number {
    return positiveInt(process.env.ALERT_429_COUNT, 50);
  }

  private externalFailureCount(): number {
    return positiveInt(process.env.ALERT_EXTERNAL_FAILURES, 10);
  }
}
