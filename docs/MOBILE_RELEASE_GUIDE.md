# Mobile release notes

- Profiles (`apps/mobile/eas.json`): `development`, `preview` (APK, HTTP allowed for LAN servers), `production`
  (AAB, HTTPS-only, auto-increment build number). `app.config.js` reads `EAS_BUILD_PROFILE`.
- Before the first store build: set the final `android.package` / `ios.bundleIdentifier` in `app.json`, run `eas init`,
  create the Android keystore through EAS (never commit it), set `EXPO_TOKEN` in GitHub secrets.
- Server: the production API address in `app.json` (`extra.apiUrl`) must be HTTPS. A user can still type another HTTPS
  address on the login screen.
- Run CI (typecheck + tests) before every build; the APK job is manual (`workflow_dispatch`).
- Backend deployment, migrations, backup and rollback: see `docs/operations/runbook.md` (not changed in this pass).

## Over-the-air updates (EAS Update)

The app checks for a published update once at launch and restarts into it, so screen and logic changes reach every phone without reinstalling. Builds use the `preview` (APK) and `production` channels; updates match a build by `runtimeVersion` (the app version in `app.json`).

- JavaScript-only change (screens, logic, texts): `cd apps/mobile && eas update --channel preview --message "<what changed>"`. Phones pick it up the next time the app opens with internet.
- Native change (new library, permission, plugin, SDK, or anything in `app.json` plugins): bump `version` in `app.json` and build a new APK. Phones on the old version keep working but never receive updates meant for the new one.
- An update never changes the server. Deploy API changes first; the offline outbox keeps working across restarts.
