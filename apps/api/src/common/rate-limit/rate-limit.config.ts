/** A fixed window: at most `limit` hits per `windowMs`. */
export interface RateWindow {
  limit: number;
  windowMs: number;
}

export interface ConcurrencyLimit {
  /** Maximum simultaneous in-flight requests. */
  max: number;
  /** Safety TTL so a crashed process can never leak a slot forever. */
  leaseMs: number;
}

export type RateTierName = 'default' | 'auth' | 'sync' | 'report' | 'export' | 'webhook';

/** Where a pre-auth per-account identifier comes from in the request body. */
export type IdentifierSource = 'email' | 'token' | 'customerCode';

export interface TierLimits {
  /** Pre-auth: per client IP. */
  ip?: RateWindow;
  /** Pre-auth: per account identifier (email or hashed token) from the request body. */
  identifier?: RateWindow;
  /** Pre-auth: per webhook connection id (query string). */
  connection?: RateWindow;
  /** Post-auth: per authenticated user. */
  user?: RateWindow;
  /** Post-auth: per user + device (x-device-id header or body deviceId). */
  device?: RateWindow;
  /** Post-auth: simultaneous in-flight requests per user. */
  concurrency?: ConcurrencyLimit;
}

export interface TierSpec {
  tier: RateTierName;
  /** Distinguishes routes inside a tier (e.g. login vs refresh) so their counters never mix. */
  name: string;
  identifierFrom?: IdentifierSource;
}

function int(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

/**
 * Limits are read on every call so environment overrides (and tests) take effect without a restart of the
 * module graph. Defaults are never lower than the limits the API enforced before tiers existed.
 */
export function limitsFor(spec: TierSpec): TierLimits {
  const windowMs = int('THROTTLE_TTL', 60_000);
  const minute = 60_000;
  switch (spec.tier) {
    case 'auth': {
      const base: Record<string, { ip: number; account: number }> = {
        login: { ip: 10, account: 10 },
        refresh: { ip: 30, account: 30 },
        'forgot-password': { ip: 5, account: 5 },
        'reset-password': { ip: 5, account: 5 },
        logout: { ip: 30, account: 30 },
        // Public portal self-registration proves identity with customer code + phone only, so it is throttled hard.
        register: { ip: 5, account: 5 },
      };
      const key = spec.name.toUpperCase().replace(/-/g, '_');
      const defaults = base[spec.name] ?? { ip: 10, account: 10 };
      return {
        ip: { limit: int(`RATE_LIMIT_AUTH_${key}_IP`, defaults.ip), windowMs: minute },
        identifier: { limit: int(`RATE_LIMIT_AUTH_${key}_ACCOUNT`, defaults.account), windowMs: minute },
      };
    }
    case 'sync': {
      const heavy = spec.name === 'push' || spec.name === 'pull';
      return {
        user: { limit: int('RATE_LIMIT_SYNC_USER', 600), windowMs: minute },
        device: { limit: int('RATE_LIMIT_SYNC_DEVICE', 600), windowMs: minute },
        concurrency: heavy
          ? { max: int(spec.name === 'push' ? 'RATE_LIMIT_SYNC_PUSH_CONCURRENCY' : 'RATE_LIMIT_SYNC_PULL_CONCURRENCY', spec.name === 'push' ? 8 : 4), leaseMs: 120_000 }
          : undefined,
      };
    }
    case 'report':
      return {
        user: { limit: int('RATE_LIMIT_REPORT_USER', 300), windowMs: minute },
        concurrency: { max: int('RATE_LIMIT_REPORT_CONCURRENCY', 6), leaseMs: 120_000 },
      };
    case 'export':
      return {
        user: { limit: int('RATE_LIMIT_EXPORT_USER', 10), windowMs: minute },
        concurrency: { max: int('RATE_LIMIT_EXPORT_CONCURRENCY', 2), leaseMs: 180_000 },
      };
    case 'webhook':
      return {
        // Platforms retry in bursts, so per-connection is generous; the per-IP ceiling still stops floods.
        connection: { limit: int('RATE_LIMIT_WEBHOOK_CONNECTION', 120), windowMs: minute },
        ip: { limit: int('RATE_LIMIT_WEBHOOK_IP', 240), windowMs: minute },
      };
    default:
      return {
        // Per-IP is a loose ceiling (offices share one NAT address); the real default limit is per user.
        ip: { limit: int('THROTTLE_IP_LIMIT', 600), windowMs },
        user: { limit: int('THROTTLE_LIMIT', 300), windowMs },
      };
  }
}
