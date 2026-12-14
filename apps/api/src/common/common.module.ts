import { Global, Module } from '@nestjs/common';
import { MetricsService } from './observability/metrics.service';
import { OperationalSignals } from './observability/operational-signals.service';
import { RateLimitStore } from './rate-limit/rate-limit.store';
import { RedisService } from '../infra/redis/redis.service';
import { VatService } from './utils/vat.service';
import { ReferenceCacheService } from './cache/reference-cache.service';
import { CacheInterceptor } from './cache/cache.interceptor';
import { ExternalHttpService } from './http/external-http.service';
import { AlertService } from './alerts/alert.service';
import { AlertEvaluatorService } from './alerts/alert-evaluator.service';

@Global()
@Module({
  providers: [
    VatService,
    MetricsService,
    OperationalSignals,
    { provide: RateLimitStore, useFactory: (redis: RedisService) => new RateLimitStore(redis), inject: [RedisService] },
    ReferenceCacheService,
    ExternalHttpService,
    AlertService,
    AlertEvaluatorService,
    CacheInterceptor,
  ],
  exports: [
    VatService,
    MetricsService,
    OperationalSignals,
    RateLimitStore,
    ReferenceCacheService,
    ExternalHttpService,
    AlertService,
    AlertEvaluatorService,
    CacheInterceptor,
  ],
})
export class CommonModule {}
