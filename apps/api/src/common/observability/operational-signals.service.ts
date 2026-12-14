import { Injectable } from '@nestjs/common';
import { SlidingWindowCounter } from './sliding-window-counter';

/**
 * In-process sliding-window counters that the alert evaluator reads. They are fed from the HTTP layer
 * (every response, including guard rejections), rate limiters, circuit breakers and background jobs.
 */
@Injectable()
export class OperationalSignals {
  private readonly http = new SlidingWindowCounter();
  private readonly http5xx = new SlidingWindowCounter();
  private readonly rateLimited = new SlidingWindowCounter();
  private readonly backgroundErrors = new SlidingWindowCounter();
  private readonly externalFailures = new SlidingWindowCounter();
  private readonly rateLimitedByTier = new Map<string, number>();
  private readonly externalFailuresByService = new Map<string, number>();
  private readonly openCircuits = new Set<string>();

  recordHttp(status: number): void {
    this.http.add();
    if (status >= 500) this.http5xx.add();
  }

  recordRateLimited(tier: string): void {
    this.rateLimited.add();
    this.rateLimitedByTier.set(tier, (this.rateLimitedByTier.get(tier) ?? 0) + 1);
  }

  recordBackgroundError(): void {
    this.backgroundErrors.add();
  }

  /** A call to an external provider failed after retries (network error, timeout or 5xx). */
  recordExternalFailure(service: string): void {
    this.externalFailures.add();
    this.externalFailuresByService.set(service, (this.externalFailuresByService.get(service) ?? 0) + 1);
  }

  setCircuit(service: string, open: boolean): void {
    if (open) this.openCircuits.add(service);
    else this.openCircuits.delete(service);
  }

  openCircuitNames(): string[] {
    return [...this.openCircuits].sort();
  }

  /** HTTP volume and 5xx count over the trailing window, used to compute an error rate. */
  httpStats(windowSeconds: number): { total: number; errors5xx: number; rate5xx: number } {
    const total = this.http.sum(windowSeconds);
    const errors5xx = this.http5xx.sum(windowSeconds);
    return { total, errors5xx, rate5xx: total === 0 ? 0 : errors5xx / total };
  }

  rateLimitedCount(windowSeconds: number): number {
    return this.rateLimited.sum(windowSeconds);
  }

  backgroundErrorCount(windowSeconds: number): number {
    return this.backgroundErrors.sum(windowSeconds);
  }

  externalFailureCount(windowSeconds: number): number {
    return this.externalFailures.sum(windowSeconds);
  }

  snapshot() {
    return {
      http5xxLast5m: this.http5xx.sum(300),
      httpLast5m: this.http.sum(300),
      rateLimitedLast5m: this.rateLimited.sum(300),
      rateLimitedByTier: Object.fromEntries(this.rateLimitedByTier),
      backgroundErrorsLast5m: this.backgroundErrors.sum(300),
      externalFailuresLast5m: this.externalFailures.sum(300),
      externalFailuresByService: Object.fromEntries(this.externalFailuresByService),
      openCircuits: this.openCircuitNames(),
    };
  }
}
