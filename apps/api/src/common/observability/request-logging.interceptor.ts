import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Observable, tap } from 'rxjs';
import { currentRequest } from './request-context';
import { MetricsService } from './metrics.service';
import type { RequestWithId } from './request-context.interceptor';

/** One structured line per HTTP response, plus counters for the metrics endpoint. */
@Injectable()
export class RequestLoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  constructor(private readonly metrics: MetricsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<RequestWithId>();
    const res = context.switchToHttp().getResponse<Response>();
    const started = Date.now();

    return next.handle().pipe(
      tap({
        next: () => this.finish(req, res, started),
        error: () => this.finish(req, res, started),
      }),
    );
  }

  private finish(req: RequestWithId, res: Response, started: number): void {
    const durationMs = Date.now() - started;
    const status = res.statusCode ?? 500;
    const ctx = currentRequest();
    const user = (req as Request & { user?: { id?: string; organizationId?: string | null } }).user;
    this.metrics.record(req.method, req.originalUrl ?? req.url ?? '', status, durationMs);
    this.logger.log(JSON.stringify({
      event: 'http_request',
      requestId: ctx?.requestId ?? req.requestId,
      method: req.method,
      path: req.originalUrl ?? req.url,
      status,
      durationMs,
      userId: user?.id,
      organizationId: user?.organizationId ?? null,
    }));
  }
}
