import { Global, Module } from '@nestjs/common';
import { RedisService } from './redis/redis.service';

/** Shared infrastructure clients. Global so rate limiting, cache, resilience and alerting reuse one connection. */
@Global()
@Module({
  providers: [{ provide: RedisService, useFactory: () => new RedisService() }],
  exports: [RedisService],
})
export class InfraModule {}
