import { config as loadDotenv } from 'dotenv';
import path from 'node:path';

// Load environment variables from a .env file so `npm run start:dev` works without
// manually exporting them. Try the current working directory first, then the repo root.
loadDotenv();
loadDotenv({ path: path.resolve(process.cwd(), '..', '..', '.env') });
loadDotenv({ path: path.resolve(__dirname, '..', '..', '..', '.env') });

export interface AppEnv {
  port: number;
  nodeEnv: string;
  corsOrigins: string[];
  jwtAccessSecret: string;
  jwtRefreshSecret: string;
  jwtAccessTtl: string;
  jwtRefreshTtlDays: number;
}

/** Secrets must be real, long random values — never placeholders or short development strings. */
function requiredSecret(name: string, minLength = 16): string {
  const value = process.env[name];
  if (!value || value.startsWith('CHANGE_ME')) {
    throw new Error(`Environment variable ${name} must be set to a real value`);
  }
  if (value.length < minLength) {
    throw new Error(`Environment variable ${name} must be at least ${minLength} characters`);
  }
  return value;
}

function integerInRange(name: string, raw: string | undefined, fallback: number, min: number, max: number): number {
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`Environment variable ${name} must be an integer between ${min} and ${max}`);
  }
  return value;
}

/**
 * Validates CORS entries instead of passing raw strings to Express.
 * The web console uses a same-origin proxy, so an empty list is valid (CORS closed).
 */
function corsOrigins(nodeEnv: string): string[] {
  const production = nodeEnv === 'production';
  const values = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean);

  for (const origin of values) {
    if (origin === '*') {
      if (production) throw new Error('CORS_ORIGINS=* is not allowed in production');
      continue;
    }
    let url: URL;
    try {
      url = new URL(origin);
    } catch {
      throw new Error(`Invalid CORS origin: ${origin}`);
    }
    if (!['http:', 'https:'].includes(url.protocol) || url.pathname !== '/' || url.search || url.hash) {
      throw new Error(`CORS origin must be a bare http(s) origin: ${origin}`);
    }
  }
  return values;
}

export function loadEnv(): AppEnv {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  return {
    // Hosting platforms (Render, Heroku...) announce the port in PORT.
    port: integerInRange('API_PORT/PORT', process.env.API_PORT ?? process.env.PORT, 3001, 1, 65535),
    nodeEnv,
    corsOrigins: corsOrigins(nodeEnv),
    jwtAccessSecret: requiredSecret('JWT_ACCESS_SECRET'),
    jwtRefreshSecret: requiredSecret('JWT_REFRESH_SECRET'),
    jwtAccessTtl: process.env.JWT_ACCESS_TTL ?? '15m',
    jwtRefreshTtlDays: integerInRange('JWT_REFRESH_TTL_DAYS', process.env.JWT_REFRESH_TTL_DAYS, 7, 1, 365),
  };
}
