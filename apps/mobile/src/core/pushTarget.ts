/** Where a tapped push notification opens. Anything unknown opens nothing (the app just comes to the front). */
export type PushTarget = 'today' | 'contracts' | 'sync';

export function pushTarget(data: unknown): PushTarget | null {
  const target = data && typeof data === 'object' ? (data as { target?: unknown }).target : undefined;
  return target === 'today' || target === 'contracts' || target === 'sync' ? target : null;
}
