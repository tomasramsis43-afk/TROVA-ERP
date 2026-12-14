/** Counts events per second and sums them over a trailing window. Bounded: old seconds are pruned on write. */
export class SlidingWindowCounter {
  private readonly buckets = new Map<number, number>();

  constructor(private readonly retentionSeconds = 900, private readonly now: () => number = Date.now) {}

  add(amount = 1): void {
    const second = Math.floor(this.now() / 1000);
    this.buckets.set(second, (this.buckets.get(second) ?? 0) + amount);
    this.prune(second);
  }

  /** Sum of events in the last `windowSeconds` seconds. */
  sum(windowSeconds: number): number {
    const current = Math.floor(this.now() / 1000);
    const from = current - windowSeconds + 1;
    let total = 0;
    for (const [second, count] of this.buckets) if (second >= from && second <= current) total += count;
    return total;
  }

  private prune(current: number): void {
    const oldest = current - this.retentionSeconds;
    for (const second of this.buckets.keys()) if (second < oldest) this.buckets.delete(second);
  }
}
