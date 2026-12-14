/**
 * Sentry error, tracing and log reporting. Imported first in main.ts so it can instrument the HTTP stack.
 * Disabled unless SENTRY_DSN is set, so local development and tests send nothing.
 */
import * as Sentry from '@sentry/nestjs';

const dsn = process.env.SENTRY_DSN?.trim();

if (dsn) {
  const rate = Number.parseFloat(process.env.SENTRY_TRACES_SAMPLE_RATE ?? '0.1');
  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? 'development',
    release: process.env.SENTRY_RELEASE ?? process.env.RENDER_GIT_COMMIT,
    tracesSampleRate: Number.isFinite(rate) && rate >= 0 && rate <= 1 ? rate : 0.1,
    // Forward console warnings and errors as Sentry logs, linked to the active trace.
    integrations: [Sentry.consoleLoggingIntegration({ levels: ['warn', 'error'] })],
    // Financial and personal data stays out of Sentry: no user info, cookies, headers, bodies or query strings.
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
  });
}

export const sentryEnabled = Boolean(dsn);
