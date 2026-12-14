import { SetMetadata } from '@nestjs/common';
import { CACHEABLE_KEY } from './cache.constants';

export interface CacheableOptions {
  /** Invalidation group; a write calls `ReferenceCacheService.invalidate(namespace)`. */
  namespace: string;
  /** Defaults to REFERENCE_CACHE_TTL_SECONDS (300). */
  ttlSeconds?: number;
}

/**
 * Marks a GET handler whose response may be served from the shared reference cache.
 * The key includes the tenant/branch scope and the normalized URL, and cross-tenant
 * bypass requests are never cached.
 */
export const Cacheable = (options: CacheableOptions) => SetMetadata(CACHEABLE_KEY, options);
