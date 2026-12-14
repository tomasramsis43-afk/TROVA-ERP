/** @type {import('next').NextConfig} */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withSentryConfig } from '@sentry/nextjs/config';

const here = path.dirname(fileURLToPath(import.meta.url));

const nextConfig = {
  output: 'standalone',
  // In a monorepo the traced files live above the app directory.
  experimental: { outputFileTracingRoot: path.join(here, '../../') },
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
        ],
      },
    ];
  },
};

// Sentry wraps the build to instrument server code. Source maps are uploaded only when SENTRY_AUTH_TOKEN is set.
export default withSentryConfig(nextConfig, {
  org: 'tr-q3',
  project: 'trova-erp-web',
  sentryUrl: 'https://de.sentry.io/',
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  telemetry: false,
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
});
