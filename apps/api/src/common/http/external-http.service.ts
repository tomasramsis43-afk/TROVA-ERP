import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { OperationalSignals } from '../observability/operational-signals.service';
import { RedisService } from '../../infra/redis/redis.service';

export interface ExternalRequestOptions {
  /** Per-attempt deadline. Defaults to EXTERNAL_HTTP_TIMEOUT_MS (10s). */
  timeoutMs?: number;
  /** Extra attempts after the first. Defaults to 2 for idempotent methods and 0 for POST. */
  retries?: number;
  /** Allow retries for a non-idempotent method (only when the provider is safe to call twice). */
  retryUnsafe?: boolean;
  /** Base delay for exponential backoff with jitter. */
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** Set to false for probes that must not trip the shared breaker. */
  breaker?: boolean;
}

export interface CircuitSnapshot {
  service: string;
  open: boolean;
  failures: number;
  openUntil: string | null;
}

interface CircuitState {
  failures: number;
  openUntil: number;
}

const CIRCUIT_PREFIX = 'cb:v1:open:';

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function nonNegativeInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

/** Exponential backoff with jitter: no synchronized retry storms across instances. */
function backoffMs(attempt: number, base: number, max: number): number {
  const ceiling = Math.min(max, base * 2 ** attempt);
  return Math.floor(ceiling / 2 + Math.random() * (ceiling / 2));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Shared HTTP client for optional external providers (ETA, WhatsApp, Google Vision, e-commerce).
 *
 * - every attempt has a deadline, so a hanging provider cannot pin a request forever;
 * - safe methods retry with exponential backoff + jitter on network errors, timeouts, 429 and 5xx;
 *   POST is never retried unless a caller explicitly opts in (no duplicate documents/messages);
 * - a per-provider circuit breaker trips after repeated failures and fails fast for a cooldown,
 *   with the open flag shared through Redis when available and kept in memory otherwise.
 */
@Injectable()
export class ExternalHttpService {
  private readonly logger = new Logger('ExternalHttp');
  private readonly circuits = new Map<string, CircuitState>();

  constructor(
    private readonly redis: RedisService,
    private readonly signals: OperationalSignals,
  ) {}

  async request(service: string, url: string, init: RequestInit = {}, options: ExternalRequestOptions = {}): Promise<Response> {
    const method = (init.method ?? 'GET').toUpperCase();
    const idempotent = ['GET', 'HEAD', 'PUT', 'DELETE', 'OPTIONS'].includes(method);
    const retries =
      options.retries ??
      (idempotent || options.retryUnsafe
        ? nonNegativeInt(process.env.EXTERNAL_HTTP_RETRIES, 2)
        : 0);
    const timeoutMs = options.timeoutMs ?? positiveInt(process.env.EXTERNAL_HTTP_TIMEOUT_MS, 10_000);
    const baseDelay = options.baseDelayMs ?? positiveInt(process.env.EXTERNAL_HTTP_BASE_DELAY_MS, 250);
    const maxDelay = options.maxDelayMs ?? positiveInt(process.env.EXTERNAL_HTTP_MAX_DELAY_MS, 2_000);
    const breaker = options.breaker !== false;

    if (breaker && (await this.isOpen(service))) {
      throw new ServiceUnavailableException(`Integration "${service}" is temporarily unavailable (circuit open)`);
    }

    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const res = await this.fetchOnce(service, url, init, timeoutMs);
        if (attempt < retries && this.retryable(res, idempotent || options.retryUnsafe === true)) {
          await this.discard(res);
          await sleep(backoffMs(attempt, baseDelay, maxDelay));
          continue;
        }
        if (res.status >= 500) this.failure(service, breaker);
        else this.success(service);
        return res;
      } catch (error) {
        lastError = error;
        if (attempt < retries) {
          await sleep(backoffMs(attempt, baseDelay, maxDelay));
          continue;
        }
      }
    }

    this.failure(service, breaker);
    throw this.toHttpError(service, lastError);
  }

  /** Convenience for providers whose error body matters; never throws on a non-2xx status by itself. */
  async requestJson<T>(service: string, url: string, init: RequestInit = {}, options: ExternalRequestOptions = {}): Promise<T> {
    const res = await this.request(service, url, init, options);
    return (await res.json().catch(() => ({}))) as T;
  }

  /** Diagnostic snapshot for /health/integrations and /health/metrics. */
  circuitsSnapshot(): CircuitSnapshot[] {
    return [...this.circuits.entries()]
      .map(([service, state]) => ({
        service,
        open: state.openUntil > Date.now(),
        failures: state.failures,
        openUntil: state.openUntil > Date.now() ? new Date(state.openUntil).toISOString() : null,
      }))
      .sort((a, b) => a.service.localeCompare(b.service));
  }

  private async fetchOnce(service: string, url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const callerSignal = init.signal;
    const forwardAbort = () => controller.abort();
    callerSignal?.addEventListener('abort', forwardAbort, { once: true });
    const started = Date.now();
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } catch (error) {
      if (timedOut) {
        this.logger.warn(JSON.stringify({ event: 'external_timeout', service, timeoutMs, elapsedMs: Date.now() - started }));
        throw new ServiceUnavailableException(`Integration "${service}" did not answer within ${timeoutMs} ms`);
      }
      throw error;
    } finally {
      clearTimeout(timer);
      callerSignal?.removeEventListener('abort', forwardAbort);
    }
  }

  private retryable(res: Response, safe: boolean): boolean {
    if (!safe) return false;
    return res.status === 429 || res.status >= 500;
  }

  private async discard(res: Response): Promise<void> {
    // Drain small bodies so the socket can be reused; never read an unbounded payload.
    try {
      if (res.body) await res.body.cancel();
    } catch {
      // Ignore: the response is being discarded anyway.
    }
  }

  private async isOpen(service: string): Promise<boolean> {
    const local = this.circuits.get(service);
    if (local && local.openUntil > Date.now()) {
      this.signals.setCircuit(service, true);
      return true;
    }
    const shared = await this.redis.run(
      async (client) => (await client.get(`${CIRCUIT_PREFIX}${service}`)) !== null,
      () => false,
    );
    if (shared) {
      // Another instance tripped it; fail fast locally for the normal cooldown.
      const state = this.circuits.get(service) ?? { failures: 0, openUntil: 0 };
      state.openUntil = Date.now() + this.cooldownMs();
      this.circuits.set(service, state);
      this.signals.setCircuit(service, true);
      return true;
    }
    this.signals.setCircuit(service, false);
    return false;
  }

  private failure(service: string, breaker: boolean): void {
    this.signals.recordExternalFailure(service);
    if (!breaker) return;
    const state = this.circuits.get(service) ?? { failures: 0, openUntil: 0 };
    state.failures += 1;
    if (state.failures >= this.threshold()) {
      state.openUntil = Date.now() + this.cooldownMs();
      this.signals.setCircuit(service, true);
      this.logger.warn(JSON.stringify({ event: 'circuit_open', service, failures: state.failures }));
      void this.redis.run(
        async (client) => {
          await client.set(`${CIRCUIT_PREFIX}${service}`, '1', 'PX', this.cooldownMs());
          return true;
        },
        () => true,
      );
    }
    this.circuits.set(service, state);
  }

  private success(service: string): void {
    const state = this.circuits.get(service);
    if (state) {
      state.failures = 0;
      state.openUntil = 0;
      this.circuits.set(service, state);
    }
    this.signals.setCircuit(service, false);
    void this.redis.run(
      async (client) => client.del(`${CIRCUIT_PREFIX}${service}`),
      () => 0,
    );
  }

  private threshold(): number {
    return positiveInt(process.env.EXTERNAL_CIRCUIT_FAILURES, 5);
  }

  private cooldownMs(): number {
    return positiveInt(process.env.EXTERNAL_CIRCUIT_COOLDOWN_MS, 30_000);
  }

  /** Never include the URL: it can carry provider API keys (for example Google Vision). */
  private toHttpError(service: string, error: unknown): Error {
    if (error instanceof ServiceUnavailableException) return error;
    const message = error instanceof Error ? error.message : String(error);
    this.logger.warn(JSON.stringify({ event: 'external_failure', service, message: message.slice(0, 200) }));
    return new ServiceUnavailableException(`Integration "${service}" is unreachable`);
  }
}
