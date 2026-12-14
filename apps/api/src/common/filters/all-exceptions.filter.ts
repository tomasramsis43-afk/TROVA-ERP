import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import type { Request, Response } from 'express';
import { currentRequest } from '../observability/request-context';

/** Bilingual message for rate-limited requests, matching the Arabic + English UI. */
export const TOO_MANY_REQUESTS_MESSAGE = {
  ar: 'عدد الطلبات كبير جدًا. يرجى الانتظار قليلًا ثم المحاولة مرة أخرى.',
  en: 'Too many requests. Please wait a moment and try again.',
};

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<Request & { requestId?: string }>();
    const isHttp = exception instanceof HttpException;
    const status = isHttp ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const requestId = currentRequest()?.requestId ?? req.requestId;

    this.logger.error(JSON.stringify({
      event: 'http_error',
      requestId,
      method: req.method,
      path: req.originalUrl ?? req.url,
      status,
      message: exception instanceof Error ? exception.message : String(exception),
      stack: !isHttp && exception instanceof Error ? exception.stack : undefined,
    }));

    // Only unexpected failures go to Sentry; 4xx are normal client outcomes. No-op when Sentry is disabled.
    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      Sentry.withScope((scope) => {
        if (requestId) scope.setTag('request_id', requestId);
        scope.setTag('route', `${req.method} ${req.route?.path ?? req.path}`);
        Sentry.captureException(exception);
      });
    }

    const rateLimited = status === HttpStatus.TOO_MANY_REQUESTS;
    const retryAfter = rateLimited ? Number(res.getHeader('Retry-After')) || undefined : undefined;
    const body = rateLimited
      ? { message: TOO_MANY_REQUESTS_MESSAGE, ...(retryAfter ? { retryAfterSeconds: retryAfter } : {}) }
      : isHttp
        ? exception.getResponse()
        : 'Internal server error';
    // Every error response (429 included) must be traceable by the caller.
    if (requestId && !res.getHeader('x-request-id')) res.setHeader('x-request-id', requestId);
    res.status(status).json({
      statusCode: status,
      error: typeof body === 'string' ? { message: body } : body,
      requestId,
      timestamp: new Date().toISOString(),
    });
  }
}
