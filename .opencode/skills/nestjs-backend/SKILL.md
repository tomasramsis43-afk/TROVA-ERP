# nestjs-backend

**Domain:** NestJS architecture, services, controllers, DTOs, validation, guards, middleware and API design.

## When to use

Use this skill when creating or modifying NestJS controllers, services, DTOs, guards, interceptors, middleware, filters, or pipes inside `apps/api`. It covers the NestJS-specific mechanics; ERP domain rules live in the domain skills.

## Actual NestJS setup (from code)

- **Main bootstrap:** `apps/api/src/main.ts`
  - `NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true })` — rawBody needed for HMAC webhook verification.
  - `app.set('trust proxy', 1)` — Render load balancer; `req.ip` is the caller.
  - Request ID middleware assigns `x-request-id` before guards so auth failures carry it.
  - `helmet()`, `compressionMiddleware()`, `enableCors({ origin: env.corsOrigins, credentials: true })`.
  - `app.setGlobalPrefix('api/v1')`.
  - Global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`.
  - Global `AllExceptionsFilter`.
  - Swagger only when `NODE_ENV !== 'production'` or `SWAGGER_ENABLED=true`.
- **AppModule:** `apps/api/src/app.module.ts` — global guards and interceptors registered via `APP_GUARD` / `APP_INTERCEPTOR`. `HttpOutcomeMiddleware` applied to `*` routes.

## Controller conventions

- Route prefix matches module name (e.g. `@Controller('auth')` → `/api/v1/auth`).
- Every controller method must have an access decorator: `@Public()`, `@AnyAuthenticated()`, or `@RequirePermissions('code:action')`. Forbidden by default: a route without an access rule answers 403.
- DTOs use `class-validator` decorators (`@IsEmail`, `@IsString`, `@MinLength`, etc.) and `class-transformer` for transformation.
- Return types should be explicit; avoid returning Prisma models directly where possible — map to DTOs.

## Service conventions

- Services are `@Injectable()` and receive dependencies via constructor.
- Business logic that writes money or stock must run inside a Prisma transaction (`prisma.$transaction`).
- All writes are tenant-scoped automatically by `PrismaService.$use`; do not manually add `organizationId` in service code unless bypassing tenant context (e.g. `AuthService.withoutTenant`).

## Guard conventions (actual order in AppModule)

1. `PreAuthRateLimitGuard` — IP / account / connection limits before auth. Must never crash on public routes.
2. `JwtAuthGuard` — extends `AuthGuard('jwt')`; skips when `@Public()`.
3. `PostAuthRateLimitGuard` — per-user / device / concurrency limits after auth. Anonymous routes pass.
4. `ResourceScopeGuard` — resolves `/:id` resource in tenant/branch scope before permission checks; answers 404 (not 403) for out-of-scope ids.
5. `PermissionsGuard` — requires all listed permissions; denies by default.

## Known defect to repair

**`PreAuthRateLimitGuard.skipped` TypeError:** In `apps/api/src/common/rate-limit/rate-limit.guard.ts`, `skipped()` calls `this.reflector.getAllAndOverride(...)`. If `this.reflector` is undefined (possible when the guard is registered as `APP_GUARD` before full module initialization), this throws `TypeError: Cannot read properties of undefined (reading 'getAllAndOverride')`.

Fix: add a defensive `if (!this.reflector) return true;` guard in `skipped()` (and `specOf()`). Verify `/api/v1/health/live` and `/api/v1/health/ready` respond after the fix.

## Acceptance criteria

- [ ] Every new route has an explicit access decorator (`@Public`, `@AnyAuthenticated`, or `@RequirePermissions`).
- [ ] DTOs are validated by the global `ValidationPipe` (whitelist on).
- [ ] Guards are registered in the correct order; `ResourceScopeGuard` precedes `PermissionsGuard`.
- [ ] `PreAuthRateLimitGuard.skipped()` does not throw when `reflector` is unavailable.
- [ ] `/api/v1/health/live` and `/api/v1/health/ready` return 200.
- [ ] `npm run typecheck` passes in `apps/api`.
- [ ] No duplicate guard/interceptor logic across modules.

## Testing requirements

- [ ] Run `apps/api/src/common/guards/*.spec.ts`, `rate-limit/*.spec.ts`, `filters/*.spec.ts`.
- [ ] Run `apps/api/test/security.e2e.spec.ts` and `apps/api/test/idor-sweep.e2e.spec.ts`.
- [ ] Run `npm run test` in `apps/api`.

## Related skills

- `erp-architecture` — module boundaries and system shape.
- `postgres-prisma` — database access from services.
- `rbac-security` — guards, permissions, authentication.
- `testing-qa` — how to test NestJS controllers/services.