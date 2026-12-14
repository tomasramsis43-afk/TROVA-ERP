import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { OperationalSignals } from './operational-signals.service';

/** Feeds the operational signals with every finished response. Health probes are excluded so they cannot dilute rates. */
@Injectable()
export class HttpOutcomeMiddleware implements NestMiddleware {
  constructor(private readonly signals: OperationalSignals) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const path = req.originalUrl ?? req.url ?? '';
    if (!path.includes('/health')) res.once('finish', () => this.signals.recordHttp(res.statusCode));
    next();
  }
}
