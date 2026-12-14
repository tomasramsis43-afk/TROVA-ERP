import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { Observable } from 'rxjs';
import { requestStorage } from './request-context';

export type RequestWithId = Request & { requestId?: string };

/** Assigns one id per request and makes it available to logs, audit records and error responses. */
@Injectable()
export class RequestContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<RequestWithId>();
    const res = context.switchToHttp().getResponse<Response>();
    const requestId = req.requestId ?? (typeof req.headers['x-request-id'] === 'string' ? req.headers['x-request-id'] : randomUUID());
    req.requestId = requestId;
    res.setHeader?.('x-request-id', requestId);

    const userAgent = req.headers['user-agent'];
    const ctx = { requestId, ip: req.ip, userAgent: typeof userAgent === 'string' ? userAgent : undefined };
    return new Observable((subscriber) => requestStorage.run(ctx, () => next.handle().subscribe(subscriber)));
  }
}
