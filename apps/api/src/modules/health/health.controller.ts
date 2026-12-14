import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Public, RequirePermissions } from '../../common/decorators/auth.decorators';
import { SkipRateLimit } from '../../common/rate-limit/rate-limit.decorators';
import { AlertEvaluatorService } from '../../common/alerts/alert-evaluator.service';
import { AlertService } from '../../common/alerts/alert.service';
import { ExternalHttpService } from '../../common/http/external-http.service';
import { ReferenceCacheService } from '../../common/cache/reference-cache.service';
import { MetricsService } from '../../common/observability/metrics.service';
import { integrationDiagnostics } from '../../common/utils/integration-diagnostics';
import { RedisService } from '../../infra/redis/redis.service';
import { PrismaService } from '../../database/prisma.service';

@ApiTags('health')
// Platform probes and monitors poll these; they must never be rate limited.
@SkipRateLimit()
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly metrics: MetricsService,
    private readonly redis: RedisService,
    private readonly cache: ReferenceCacheService,
    private readonly external: ExternalHttpService,
    private readonly alerts: AlertService,
    private readonly evaluator: AlertEvaluatorService,
  ) {}

  /** Liveness: the process is up. Never touches the database. */
  @Public()
  @Get('live')
  live() {
    return { status: 'ok', time: new Date().toISOString() };
  }

  /** Readiness: the database is reachable and the API can serve requests. */
  @Public()
  @Get('ready')
  async ready() {
    await this.prisma.$queryRaw`SELECT 1`;
    const redis = await this.redis.ping();
    return { status: 'ready', redis: redis.state, time: new Date().toISOString() };
  }

  /** Backwards-compatible alias for existing monitors. */
  @Public()
  @Get()
  check() {
    return this.ready();
  }

  /** Optional-integration configuration: names and booleans only, never secret values. */
  @ApiBearerAuth()
  @RequirePermissions('settings:view')
  @Get('integrations')
  async integrations() {
    const connections = await this.prisma.ecommerceConnection.findMany({
      select: { isActive: true, webhookSecret: true },
    });
    return {
      ...integrationDiagnostics(),
      ecommerce: {
        connections: connections.length,
        activeConnections: connections.filter((c) => c.isActive).length,
        webhooksConfigured: connections.filter((c) => c.isActive && !!c.webhookSecret).length,
      },
      circuits: this.external.circuitsSnapshot(),
      time: new Date().toISOString(),
    };
  }

  /** Minimal operational counters and the last 100 request samples. */
  @ApiBearerAuth()
  @RequirePermissions('settings:view')
  @Get('metrics')
  getMetrics() {
    return {
      ...this.metrics.snapshot(),
      cache: this.cache.snapshot(),
      redis: this.redis.state,
      circuits: this.external.circuitsSnapshot(),
      alerts: this.evaluator.snapshot(),
      alertService: this.alerts.snapshot(),
    };
  }

  /** Alerting status and the currently active alert keys. */
  @ApiBearerAuth()
  @RequirePermissions('settings:view')
  @Get('alerts')
  alertStatus() {
    return {
      ...this.evaluator.snapshot(),
      service: this.alerts.snapshot(),
      circuits: this.external.circuitsSnapshot(),
    };
  }
}
