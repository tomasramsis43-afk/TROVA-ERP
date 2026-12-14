import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { RedisService } from '../../infra/redis/redis.service';

export type AlertSeverity = 'info' | 'warning' | 'critical';

export interface Alert {
  /** Stable identifier used for de-duplication and cooldown (for example `http_5xx_rate`). */
  key: string;
  severity: AlertSeverity;
  message: string;
  details?: Record<string, unknown>;
}

export interface AlertChannel {
  readonly name: string;
  send(alert: Alert): Promise<void>;
}

const COOLDOWN_PREFIX = 'alert:cooldown:v1:';
const SEVERITY_RANK: Record<AlertSeverity, number> = { info: 1, warning: 2, critical: 3 };

function severityAtLeast(value: string | undefined, minimum: AlertSeverity): boolean {
  const rank = SEVERITY_RANK[(value ?? '').toLowerCase() as AlertSeverity] ?? SEVERITY_RANK.warning;
  return rank >= SEVERITY_RANK[minimum];
}

function cooldownMs(): number {
  const parsed = Number(process.env.ALERT_COOLDOWN_SECONDS);
  return (Number.isFinite(parsed) && parsed >= 0 ? parsed : 900) * 1000;
}

/**
 * Sends operational alerts to every configured channel. Delivery is best effort: a failing
 * channel never fails the request or the evaluator, and a fingerprint is sent at most once per
 * cooldown window. The cooldown is shared through Redis when available and kept in process
 * memory otherwise, so a Redis outage degrades to per-instance de-duplication instead of silence.
 *
 * Channels are pluggable: `ALERT_WEBHOOK_URL` adds a generic JSON webhook (Slack/Teams/n8n),
 * and a deployment can register additional `AlertChannel` providers.
 */
@Injectable()
export class AlertService {
  private readonly logger = new Logger('Alerts');
  private readonly channels: AlertChannel[];
  private readonly memoryCooldown = new Map<string, number>();
  private readonly sentByKey = new Map<string, { at: string; severity: AlertSeverity; suppressed: number }>();

  constructor(private readonly redis: RedisService) {
    this.channels = [new LogAlertChannel()];
    const webhook = process.env.ALERT_WEBHOOK_URL?.trim();
    if (webhook) this.channels.push(new WebhookAlertChannel(webhook));
  }

  /** Registers an extra channel at runtime (plugins/tests). */
  addChannel(channel: AlertChannel): void {
    this.channels.push(channel);
  }

  enabled(): boolean {
    return process.env.ALERT_ENABLED !== 'false';
  }

  minimumSeverity(): AlertSeverity {
    const value = (process.env.ALERT_MIN_SEVERITY ?? 'warning').toLowerCase();
    return value === 'info' || value === 'critical' ? value : 'warning';
  }

  /**
   * Raises an alert unless it is below the configured severity or still inside its cooldown.
   * Returns true when at least one channel accepted it.
   */
  async raise(alert: Alert): Promise<boolean> {
    if (!this.enabled() || !severityAtLeast(alert.severity, this.minimumSeverity())) return false;
    if (!(await this.acquireCooldown(alert.key))) {
      const record = this.sentByKey.get(alert.key);
      if (record) record.suppressed += 1;
      return false;
    }
    this.sentByKey.set(alert.key, { at: new Date().toISOString(), severity: alert.severity, suppressed: 0 });
    const results = await Promise.allSettled(this.channels.map((channel) => channel.send(alert)));
    const failures = results.filter((r) => r.status === 'rejected').length;
    if (failures > 0) {
      // Never log channel internals: a webhook URL may contain a token.
      this.logger.warn(JSON.stringify({ event: 'alert_channel_failed', key: alert.key, channels: failures }));
    }
    return failures < results.length;
  }

  snapshot() {
    return {
      enabled: this.enabled(),
      minimumSeverity: this.minimumSeverity(),
      channels: this.channels.map((c) => c.name),
      cooldownSeconds: cooldownMs() / 1000,
      recentlySent: [...this.sentByKey.entries()].map(([key, value]) => ({ key, ...value })),
    };
  }

  /** Atomically claims the cooldown slot. Redis NX gives cross-instance de-duplication. */
  private async acquireCooldown(key: string): Promise<boolean> {
    const redisKey = `${COOLDOWN_PREFIX}${createHash('sha1').update(key).digest('hex').slice(0, 32)}`;
    const ttl = cooldownMs();
    return this.redis.run(
      async (client) => {
        const result = await client.set(redisKey, '1', 'PX', ttl, 'NX');
        return result === 'OK';
      },
      () => {
        const now = Date.now();
        const until = this.memoryCooldown.get(key) ?? 0;
        if (until > now) return false;
        this.memoryCooldown.set(key, now + ttl);
        // Bound the map so a long-running process cannot grow without limit.
        if (this.memoryCooldown.size > 1_000) {
          for (const [entry, expiresAt] of this.memoryCooldown) if (expiresAt <= now) this.memoryCooldown.delete(entry);
        }
        return true;
      },
    );
  }
}

/** Always on: structured line so logs can be scraped even without a webhook. */
class LogAlertChannel implements AlertChannel {
  readonly name = 'log';
  private readonly logger = new Logger('Alert');

  async send(alert: Alert): Promise<void> {
    const line = JSON.stringify({
      event: 'alert',
      key: alert.key,
      severity: alert.severity,
      message: alert.message,
      details: alert.details ?? {},
      at: new Date().toISOString(),
    });
    if (alert.severity === 'critical') this.logger.error(line);
    else if (alert.severity === 'warning') this.logger.warn(line);
    else this.logger.log(line);
  }
}

/**
 * Generic JSON webhook with a hard deadline. Delivery is deliberately not retried: an alert is
 * informational, and retrying can duplicate pages. The URL is never logged.
 */
class WebhookAlertChannel implements AlertChannel {
  readonly name = 'webhook';

  constructor(private readonly url: string) {}

  async send(alert: Alert): Promise<void> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5_000);
    try {
      const res = await fetch(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          text: `[${alert.severity.toUpperCase()}] ${alert.message}`,
          alert,
          at: new Date().toISOString(),
        }),
      });
      if (!res.ok) throw new Error(`webhook answered ${res.status}`);
    } finally {
      clearTimeout(timer);
    }
  }
}
