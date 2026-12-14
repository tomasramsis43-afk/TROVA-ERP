/** Metadata key for `@Cacheable(...)`. */
export const CACHEABLE_KEY = 'erp:cacheable';

/**
 * Namespaces group cached responses so a write can invalidate exactly the reference data it changed.
 * Only low-volatility reference data belongs here: never stock, balances, credit limits or journals.
 */
export const CACHE_NAMESPACES = {
  catalog: 'catalog',
  admin: 'admin',
  routes: 'routes',
} as const;

export type CacheNamespace = (typeof CACHE_NAMESPACES)[keyof typeof CACHE_NAMESPACES];
