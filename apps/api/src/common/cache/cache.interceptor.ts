import { CallHandler, ExecutionContext, Injectable, NestInterceptor, StreamableFile } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { createHash } from 'node:crypto';
import { Observable, firstValueFrom, from, map } from 'rxjs';
import { CacheableOptions } from './cache.decorators';
import { CACHEABLE_KEY } from './cache.constants';
import { ReferenceCacheService } from './reference-cache.service';

/** Responses larger than this are never cached or hashed for an ETag. */
const MAX_CACHEABLE_BYTES = 512 * 1024;

/** Path + sorted query: equivalent requests share an entry regardless of parameter order. */
function normalizedKey(req: Request): string {
  const raw = req.originalUrl ?? req.url ?? '';
  try {
    const url = new URL(raw, 'http://internal');
    const sorted = [...url.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b));
    return `${url.pathname}?${new URLSearchParams(sorted).toString()}`;
  } catch {
    return raw;
  }
}

/**
 * Two responsibilities for read endpoints:
 *
 * 1. Cache-aside for handlers marked `@Cacheable(...)`. The key carries the tenant/branch scope;
 *    cross-tenant bypass and unauthenticated requests are never cached.
 * 2. A weak ETag on every JSON GET/HEAD response, answering `If-None-Match` with 304 so clients
 *    and the mobile sync can revalidate cheaply without downloading unchanged reference data.
 *
 * Mutable financial truth (stock, balances, credit limits, journals) is deliberately never
 * decorated with `@Cacheable`; those endpoints are still served fresh and only get an ETag.
 */
@Injectable()
export class CacheInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly cache: ReferenceCacheService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    const method = (req.method ?? 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') return next.handle();

    const meta = this.reflector.getAllAndOverride<CacheableOptions | undefined>(CACHEABLE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!meta) return next.handle().pipe(map((data) => this.finalize(req, res, data)));

    const scope = this.cache.scope();
    if (!scope.cacheable) {
      res.setHeader('X-Cache', 'BYPASS');
      return next.handle().pipe(map((data) => this.finalize(req, res, data)));
    }

    const key = normalizedKey(req);
    return from(
      this.cache.getOrSet(meta.namespace, key, () => firstValueFrom(next.handle()), { ttlSeconds: meta.ttlSeconds }),
    ).pipe(
      map(({ value, hit }) => {
        res.setHeader('X-Cache', hit ? 'HIT' : 'MISS');
        return this.finalize(req, res, value);
      }),
    );
  }

  /** Adds a weak ETag and turns a matching `If-None-Match` into 304. */
  private finalize(req: Request, res: Response, data: unknown): unknown {
    if (data === null || data === undefined || typeof data !== 'object') return data;
    if (data instanceof StreamableFile || Buffer.isBuffer(data)) return data;

    let json: string;
    try {
      json = JSON.stringify(data);
    } catch {
      return data;
    }
    // Express already sets these for large binary responses; do not hash big payloads.
    if (json.length > MAX_CACHEABLE_BYTES) return data;

    const etag = `W/"${createHash('sha1').update(json).digest('base64url').slice(0, 27)}"`;
    res.setHeader('ETag', etag);
    // Tenant-scoped data: clients may store it, shared caches must revalidate every time.
    if (!res.getHeader('Cache-Control')) res.setHeader('Cache-Control', 'private, no-cache');

    const header = req.headers['if-none-match'];
    const candidates = typeof header === 'string' ? header.split(',').map((value) => value.trim()) : [];
    if (candidates.includes(etag)) {
      res.status(304);
      return undefined;
    }
    return data;
  }
}
