/**
 * Dynamic Expo config layered on app.json.
 * Production builds (EAS profile "production") are HTTPS-only: Android cleartext traffic is disabled.
 * Development and preview builds keep plain HTTP so a local API (app.json `extra.apiUrl`) still works.
 */
module.exports = ({ config }) => {
  const production = process.env.EAS_BUILD_PROFILE === 'production';
  const plugins = (config.plugins ?? []).map((p) =>
    Array.isArray(p) && p[0] === 'expo-build-properties'
      ? [p[0], { ...p[1], android: { ...p[1].android, usesCleartextTraffic: !production } }]
      : p,
  );

  // Over-the-air updates (EAS Update). Enabled only when EXPO_PROJECT_ID is provided (Expo project ID from expo.dev),
  // so builds without it still work and simply never check for updates.
  const projectId = process.env.EXPO_PROJECT_ID || config.extra?.eas?.projectId;
  const updates = projectId
    ? {
        url: `https://u.expo.dev/${projectId}`,
        enabled: true,
        checkAutomatically: 'ON_LOAD',
        fallbackToCacheTimeout: 0,
        requestHeaders: { 'expo-channel-name': 'production' },
      }
    : { enabled: false };

  // Android refuses to install an APK whose versionCode is not higher than the installed one, so CI builds bump it.
  const runNumber = Number(process.env.GITHUB_RUN_NUMBER);
  const android = { ...config.android, versionCode: Number.isInteger(runNumber) && runNumber > 0 ? runNumber : config.android?.versionCode };

  return {
    ...config,
    plugins,
    android,
    updates,
    extra: { ...config.extra, ...(projectId ? { eas: { projectId } } : {}) },
  };
};
