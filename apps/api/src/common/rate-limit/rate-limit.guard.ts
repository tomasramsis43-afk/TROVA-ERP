import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { createHash } from 'node:crypto';
import { OperationalSignals } from '../observability/operational-signals.service';
import { TierSpec, limitsFor } from './rate-limit.config';
import { RATE_LIMIT_KEY, SKIP_RATE_LIMIT_KEY } from './rate-limit.decorators';
import { RateLimitStore } from './rate-limit.store';

type Req = Request & { requestId?: string; user?: { id?: string } };

function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 32);
}

function bodyOf(req: Req): Record<string, unknown> {
  return req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
}

/** Account identifier from the body, hashed so emails and tokens never appear in Redis keys. */
function identifierOf(req: Req, source: TierSpec['identifierFrom']): string | null {
  const body = bodyOf(req);
  if (source === 'email') {
    const email = body.email;
    return typeof email === 'string' && email.length > 0 && email.length <= 254 ? digest(email.trim().toLowerCase()) : null;
  }
  if (source === 'token') {
    const token = body.refreshToken ?? body.token;
    return typeof token === 'string' && token.length > 0 && token.length <= 4096 ? digest(token) : null;
  }
  if (source === 'customerCode') {
    const code = body.customerCode;
    return typeof code === 'string' && code.length > 0 && code.length <= 64 ? digest(code.trim().toLowerCase()) : null;
  }
  return null;
}

function deviceOf(req: Req): string | null {
  const header = req.headers['x-device-id'];
  const candidate = typeof header === 'string' ? header : bodyOf(req).deviceId;
  return typeof candidate === 'string' && candidate.length > 0 && candidate.length <= 100 ? candidate : null;
}

@Injectable()
abstract class BaseRateLimitGuard implements CanActivate {
  constructor(
    protected readonly reflector: Reflector,
    protected readonly store: RateLimitStore,
    protected readonly signals: OperationalSignals,
  ) {}

  abstract canActivate(context: ExecutionContext): Promise<boolean>;

  protected skipped(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    // Defensive: Reflector may not be injected when this guard is registered as APP_GUARD
    // before the module graph fully initializes. Never let rate limiting crash a request.
    if (!this.reflector) return true;
    return Boolean(this.reflector.getAllAndOverride<boolean>(SKIP_RATE_LIMIT_KEY, [context.getHandler(), context.getClass()]));
  }

  protected specOf(context: ExecutionContext): TierSpec {
    // Defensive: same reflector guard as skipped().
    if (!this.reflector) {
      const handler = context.getHandler();
      return { tier: 'default', name: `${context.getClass().name}.${handler ? handler.name : 'unknown'}` };
    }
    const decorated = this.reflector.getAllAndOverride<TierSpec | undefined>(RATE_LIMIT_KEY, [context.getHandler(), context.getClass()]);
    if (decorated) return decorated;
    // Default tier: user limits are per route (as before tiers existed), so one chatty screen cannot starve another.
    const handler = context.getHandler();
    return { tier: 'default', name: `${context.getClass().name}.${handler ? handler.name : 'unknown'}` };
  }

  protected reject(res: Response, req: Req, tier: string, scope: string, retryAfterMs: number): never {
    const seconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
    res.setHeader('Retry-After', String(seconds));
    // The request-id middleware normally sets this already; keep it guaranteed on every 429.
    if (req.requestId && !res.getHeader('x-request-id')) res.setHeader('x-request-id', req.requestId);
    this.signals.recordRateLimited(`${tier}:${scope}`);
    throw new HttpException({ message: 'Too Many Requests', tier, scope, retryAfterSeconds: seconds }, HttpStatus.TOO_MANY_REQUESTS);
  }
}

/** Runs before authentication: limits that must work for anonymous callers (per IP, account, connection). */
@Injectable()
export class PreAuthRateLimitGuard extends BaseRateLimitGuard {
  // Declared explicitly: a class without its own constructor can lose `design:paramtypes` in some
  // build pipelines, which leaves Nest injecting nothing and crashes on the first request.
  constructor(reflector: Reflector, store: RateLimitStore, signals: OperationalSignals) {
    super(reflector, store, signals);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.skipped(context)) return true;
    const http = context.switchToHttp();
    const req = http.getRequest<Req>();
    const res = http.getResponse<Response>();
    const spec = this.specOf(context);
    const limits = limitsFor(spec);
    const prefix = `${spec.tier}:${spec.name}`;

    if (limits.ip) {
      const hit = await this.store.hit(`${prefix}:ip:${req.ip ?? 'unknown'}`, limits.ip.windowMs);
      if (hit.count > limits.ip.limit) this.reject(res, req, spec.tier, 'ip', hit.ttlMs);
    }
    if (limits.identifier) {
      const id = identifierOf(req, spec.identifierFrom);
      if (id) {
        const hit = await this.store.hit(`${prefix}:acct:${id}`, limits.identifier.windowMs);
        if (hit.count > limits.identifier.limit) this.reject(res, req, spec.tier, 'account', hit.ttlMs);
      }
    }
    if (limits.connection) {
      const raw = req.query?.connectionId;
      const connection = typeof raw === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(raw) ? raw : null;
      if (connection) {
        const hit = await this.store.hit(`${prefix}:conn:${connection}`, limits.connection.windowMs);
        if (hit.count > limits.connection.limit) this.reject(res, req, spec.tier, 'connection', hit.ttlMs);
      }
    }
    return true;
  }
}

/** Runs after authentication: per-user, per-device and concurrency limits. Anonymous (public) routes pass through. */
@Injectable()
export class PostAuthRateLimitGuard extends BaseRateLimitGuard {
  constructor(reflector: Reflector, store: RateLimitStore, signals: OperationalSignals) {
    super(reflector, store, signals);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.skipped(context)) return true;
    const http = context.switchToHttp();
    const req = http.getRequest<Req>();
    const res = http.getResponse<Response>();
    const userId = req.user?.id;
    if (!userId) return true;

    const spec = this.specOf(context);
    const limits = limitsFor(spec);
    const prefix = `${spec.tier}:${spec.name}`;

    if (limits.user) {
      const hit = await this.store.hit(`${prefix}:user:${userId}`, limits.user.windowMs);
      if (hit.count > limits.user.limit) this.reject(res, req, spec.tier, 'user', hit.ttlMs);
    }
    if (limits.device) {
      const device = deviceOf(req);
      if (device) {
        const hit = await this.store.hit(`${prefix}:dev:${userId}:${device}`, limits.device.windowMs);
        if (hit.count > limits.device.limit) this.reject(res, req, spec.tier, 'device', hit.ttlMs);
      }
    }
    if (limits.concurrency) {
      const slot = await this.store.acquire(`${prefix}:user:${userId}`, limits.concurrency.max, limits.concurrency.leaseMs);
      if (!slot.acquired) this.reject(res, req, spec.tier, 'concurrency', 2_000);
      // 'close' fires for completed and aborted responses alike, so a slot can never outlive its request.
      res.once('close', () => void slot.release());
    }
    return true;
  }
}
