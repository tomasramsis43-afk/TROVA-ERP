import { SetMetadata } from '@nestjs/common';
import type { IdentifierSource, RateTierName, TierSpec } from './rate-limit.config';

export const RATE_LIMIT_KEY = 'rateLimitSpec';
export const SKIP_RATE_LIMIT_KEY = 'skipRateLimit';

/**
 * Assigns a route (or a whole controller) to a rate-limit tier. A handler-level decorator overrides the
 * controller-level one. Routes without it use the default API tier.
 */
export const RateLimit = (tier: RateTierName, name: string = tier, identifierFrom?: IdentifierSource) =>
  SetMetadata(RATE_LIMIT_KEY, { tier, name, identifierFrom } satisfies TierSpec);

/** Health probes and similar must never be rate limited. */
export const SkipRateLimit = () => SetMetadata(SKIP_RATE_LIMIT_KEY, true);
