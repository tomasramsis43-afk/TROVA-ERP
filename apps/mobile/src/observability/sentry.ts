/**
 * Crash and error reporting for the field app. The DSN comes from app.json (expo.extra.sentryDsn); without it the
 * app sends nothing. Business data stays on the device: no screenshots, view hierarchy or default PII.
 */
import * as Sentry from '@sentry/react-native';
import Constants from 'expo-constants';

const extra = Constants.expoConfig?.extra as { sentryDsn?: string } | undefined;
const dsn = extra?.sentryDsn?.trim();

if (dsn) {
  Sentry.init({
    dsn,
    environment: __DEV__ ? 'development' : 'production',
    tracesSampleRate: 0.1,
    sendDefaultPii: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
    enableAutoSessionTracking: true,
  });
}

export const sentryEnabled = Boolean(dsn);
export { Sentry };
