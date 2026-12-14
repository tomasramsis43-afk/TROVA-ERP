# rbac-security

**Domain:** Authentication, users, roles, permissions, authorization and audit trails.

## When to use

Use this skill when creating or modifying authentication, users, roles, permissions, authorization guards, or audit logging.

## Actual implementation (from code)

- **Schema models:** `User`, `LoginAttempt`, `Role`, `Permission`, `UserRole`, `RolePermission`, `RefreshToken`, `PasswordResetToken`, `AuditLog`.
- **User fields:** `email @unique`, `passwordHash`, `isActive`, `locale @default("ar")`, `branchId`, `organizationId`, `deletedAt` (soft delete), `passwordResetTokens`, `refreshTokens`, `auditLogs`, `managedWarehouses`, `approvedReceipts/issues/transfers`.
- **Auth flow:** `apps/api/src/modules/auth/` — `auth.controller.ts` (login, refresh, logout, forgot-password, reset-password, me), `auth.service.ts` (bcrypt password hashing cost 12, JWT sign, refresh token rotation, login attempt lockout 5 attempts / 15 min, dummy hash for timing safety), `jwt.strategy.ts` (passport-jwt, `ExtractJwt.fromAuthHeaderAsBearerToken`), `dto/auth.dto.ts`.
- **Rate limiting on auth:** `@RateLimit('auth', 'login'|'refresh'|...)` per IP and per account (hashed email/token). `LoginAttempt` persisted in DB (survives restarts, shared across instances).
- **Refresh tokens:** hashed (`SHA-256`) in DB, rotation on reuse (revoke entire family if reuse detected), expiry 7 days.
- **Password reset:** token SHA-256 hash stored, raw token never returned except `PASSWORD_RESET_EXPOSE_TOKEN=true` outside production. 1-hour expiry. Old unused links invalidated.

## Guard order (AppModule)

`PreAuthRateLimitGuard` → `JwtAuthGuard` → `PostAuthRateLimitGuard` → `ResourceScopeGuard` → `PermissionsGuard`.

## Authorization rules

- **Deny by default:** `PermissionsGuard` rejects any route without `@Public`, `@AnyAuthenticated`, or `@RequirePermissions`.
- **ResourceScopeGuard resolves `/:id` before permissions** → answers 404 for out-of-scope ids (never leaks existence).
- **Tenant isolation:** `PrismaService.$use` middleware scopes all reads/writes to `organizationId`; branch users confined to their branch's warehouses.
- **SYSTEM_ADMIN cross-tenant:** `x-tenant-mode: all` header allowed only if `TENANT_CROSS_ACCESS !== 'false'`; bypass is logged to audit.

## Known defect to repair

**`PreAuthRateLimitGuard.skipped` TypeError:** `apps/api/src/common/rate-limit/rate-limit.guard.ts` line 52 calls `this.reflector.getAllAndOverride(...)`. If `this.reflector` is undefined (possible when registered as `APP_GUARD`), it throws `TypeError: Cannot read properties of undefined (reading 'getAllAndOverride')`. Fix: add `if (!this.reflector) return true;` in `skipped()` and `specOf()`. Verify `/api/v1/health/live` and `/api/v1/health/ready` respond.

## Password security

- bcrypt cost 12.
- Timing-safe comparison: unknown emails still run bcrypt against `DUMMY_PASSWORD_HASH`.
- Password policy: ≥8 chars, at least one letter and one digit (`resetPassword`).
- Login lockout: 5 failed attempts → 15-minute lockout, persisted in `LoginAttempt`.

## Audit trail

- `AuditLog` model: append-only, `action`, `entity`, `entityId`, `oldData`, `newData` (Json), `reason`, `ip`, `userAgent`, `deviceId`, `createdAt`. Indexed on `(entity, entityId)`, `(userId, createdAt)`, `createdAt`, `organizationId`.
- Auth actions logged: `LOGIN`, `LOGIN_FAILED`, `FORGOT_PASSWORD`, `RESET_PASSWORD`, `PASSWORD_RESET_LINK_CREATED`.

## Acceptance criteria

- [ ] `/api/v1/health/live` and `/api/v1/health/ready` return 200 after rate-limit guard fix.
- [ ] `PreAuthRateLimitGuard.skipped()` does not throw when `reflector` is unavailable.
- [ ] Every route has an explicit access decorator; deny-by-default enforced.
- [ ] Passwords hashed with bcrypt cost 12; timing-safe comparison for unknown users.
- [ ] Refresh tokens rotated; reuse revokes entire family.
- [ ] Login lockout after 5 failures, persisted in DB.
- [ ] Password reset tokens stored as SHA-256 only; 1-hour expiry.
- [ ] Audit log records auth and financial actions with user, IP, userAgent.
- [ ] `npm run typecheck` and security tests pass.

## Testing requirements

- [ ] Run `apps/api/test/security.e2e.spec.ts`, `apps/api/test/login-lockout.e2e.spec.ts`, `apps/api/test/tenant-isolation.e2e.spec.ts`, `apps/api/test/idor-sweep.e2e.spec.ts`.
- [ ] Run `apps/api/src/common/guards/*.spec.ts`, `apps/api/src/modules/auth/auth.service.spec.ts`, `apps/api/src/modules/users/users.service.spec.ts`, `apps/api/src/modules/audit/audit.service.spec.ts`.
- [ ] Verify no route is accessible without authentication/authorization.

## Related skills

- `erp-architecture` — where RBAC fits vs. modules.
- `nestjs-backend` — guards, interceptors, decorators.
- `accounting-finance` — audit trails on posted entries.
- `inventory-warehouse` — warehouse access restrictions.
- `hr-management` — employee-user linking (`employee.userId`).
- `testing-qa` — security and authorization tests.