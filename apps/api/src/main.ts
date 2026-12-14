// Sentry must load before anything else it instruments.
import './instrument';
import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { randomUUID } from 'node:crypto';
import { AppModule } from './app.module';
import { compressionMiddleware } from './common/http/compression';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { integrationDiagnostics } from './common/utils/integration-diagnostics';
import { loadEnv } from './config/env';

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  // rawBody is required to verify HMAC signatures on e-commerce webhooks.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });

  // Render (and most hosts) put a load balancer in front: trust one hop so req.ip is the caller,
  // not the balancer (rate limiting and the audit log both use it).
  // Number of proxies in front of the API whose X-Forwarded-For entries are trusted (default 1). Behind the web
  // app's proxy plus the platform edge it is 2: then rate limits and the audit log see the real client address.
  const trustedHops = Number.parseInt(process.env.TRUST_PROXY_HOPS ?? '1', 10);
  app.set('trust proxy', Number.isInteger(trustedHops) && trustedHops >= 0 && trustedHops <= 5 ? trustedHops : 1);

  // Assign the request id before guards so even auth failures carry it in the error response.
  app.use((req: Request & { requestId?: string }, res: Response, next: NextFunction) => {
    const incoming = req.headers['x-request-id'];
    // Only short, log-safe ids are echoed; anything else gets a fresh UUID.
    req.requestId = typeof incoming === 'string' && /^[A-Za-z0-9._-]{1,64}$/.test(incoming.trim()) ? incoming.trim() : randomUUID();
    res.setHeader('x-request-id', req.requestId);
    next();
  });

  app.use(helmet());
  // gzip/brotli for JSON and text; PDF/XLSX and other already-compressed payloads are bypassed.
  app.use(compressionMiddleware());
  app.enableCors({ origin: env.corsOrigins, credentials: true });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalFilters(new AllExceptionsFilter());

  // Swagger is useful in development; disable it in production to avoid exposing the API surface.
  if (env.nodeEnv !== 'production' || process.env.SWAGGER_ENABLED === 'true') {
    const doc = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().setTitle('ERP API').setVersion('0.1.0').addBearerAuth().build(),
    );
    SwaggerModule.setup('api/docs', app, doc);
  }

  await app.listen(env.port);
  const logger = new Logger('Bootstrap');
  logger.log(`API listening on :${env.port}`);
  logger.log(`Integrations: ${JSON.stringify(integrationDiagnostics())}`);
}

void bootstrap();
