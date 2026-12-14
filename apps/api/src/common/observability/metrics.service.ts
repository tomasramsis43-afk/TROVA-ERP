import { Injectable } from '@nestjs/common';

export interface Sample {
  at: string;
  method: string;
  route: string;
  status: number;
  durationMs: number;
}

/** Small in-process metrics buffer: enough for local/Render diagnostics without another service. */
@Injectable()
export class MetricsService {
  private readonly counters = new Map<string, number>();
  private readonly recent: Sample[] = [];
  private readonly maxRecent = 100;

  record(method: string, path: string, status: number, durationMs: number): void {
    const route = this.routeOf(path);
    const key = `${method} ${route} ${status}`;
    this.counters.set(key, (this.counters.get(key) ?? 0) + 1);
    this.recent.push({ at: new Date().toISOString(), method, route, status, durationMs: Math.round(durationMs) });
    if (this.recent.length > this.maxRecent) this.recent.shift();
  }

  snapshot() {
    const byRoute = Object.fromEntries([...this.counters.entries()].sort((a, b) => b[1] - a[1]));
    const total = [...this.counters.values()].reduce((sum, n) => sum + n, 0);
    return {
      generatedAt: new Date().toISOString(),
      total,
      byRoute,
      recent: [...this.recent],
    };
  }

  /** Replaces ids and query strings so a high-cardinality URL does not explode the counter map. */
  private routeOf(path: string): string {
    return path
      .split('?')[0]
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
      .replace(/\/\d+(?=\/|$)/g, '/:id');
  }
}
