import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { AuthUser, branchScope } from '../decorators/auth.decorators';
import { tenantStorage } from '../../database/tenant-context';

/**
 * Binds the authenticated user's organization to all Prisma work done in the request.
 * SYSTEM_ADMIN may opt into cross-tenant access with `x-tenant-mode: all`, unless
 * the operator disables it with TENANT_CROSS_ACCESS=false. Every bypass is logged.
 */
@Injectable()
export class TenantContextInterceptor implements NestInterceptor {
  private readonly logger = new Logger('TenantContext');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<{ user?: AuthUser; headers?: Record<string, unknown> }>();
    const user = req.user;
    if (!user) return next.handle();

    const header = req.headers?.['x-tenant-mode'];
    const requestedAll = header === 'all' || (Array.isArray(header) && header[0] === 'all');
    const bypass = user.roles.includes('SYSTEM_ADMIN') && requestedAll && process.env.TENANT_CROSS_ACCESS !== 'false';
    if (bypass) {
      this.logger.warn(JSON.stringify({
        event: 'tenant_bypass',
        userId: user.id,
        homeOrganizationId: user.organizationId ?? null,
        requestId: (req as { requestId?: string }).requestId,
      }));
    }

    const ctx = { organizationId: user.organizationId ?? null, bypass, branchId: branchScope(user) };
    return new Observable((subscriber) =>
      tenantStorage.run(ctx, () => next.handle().subscribe(subscriber)),
    );
  }
}
