import { CanActivate, ExecutionContext, Injectable, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../../database/prisma.service';
import { tenantStorage } from '../../database/tenant-context';
import { AuthUser, branchScope, IS_PUBLIC_KEY } from '../decorators/auth.decorators';
import { SCOPE_RESOURCE_KEY, ScopeResourceModel } from '../decorators/scope.decorator';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type ScopedRequest = {
  params?: Record<string, string>;
  headers?: Record<string, unknown>;
  user?: AuthUser;
};

/**
 * Resolves a `/:id` resource in the caller's tenant/branch scope *before* permission checks.
 *
 * Without this, PermissionsGuard answers 403 for a user who lacks the module permission, even
 * when the requested id belongs to another tenant/branch. That both leaks that the id exists
 * and forces us to hand out broad module permissions just to get a 404 from the service layer.
 * An invisible record is indistinguishable from a missing one, so it answers 404.
 */
@Injectable()
export class ResourceScopeGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;

    const model = this.reflector.getAllAndOverride<ScopeResourceModel | undefined>(SCOPE_RESOURCE_KEY, targets);
    if (!model) return true;

    const req = context.switchToHttp().getRequest<ScopedRequest>();
    const user = req.user;
    if (!user) return true;

    const id = req.params?.id;
    // Malformed ids are left to ParseUUIDPipe/ValidationPipe so the API keeps answering 400.
    if (!id || !UUID.test(id)) return true;

    const tenantMode = req.headers?.['x-tenant-mode'];
    const requestedAll = tenantMode === 'all' || (Array.isArray(tenantMode) && tenantMode[0] === 'all');
    const bypass = user.roles.includes('SYSTEM_ADMIN') && requestedAll && process.env.TENANT_CROSS_ACCESS !== 'false';
    const ctx = { organizationId: user.organizationId ?? null, bypass, branchId: branchScope(user) };

    const found = await tenantStorage.run(ctx, () => this.findVisible(model, id));
    if (!found) throw new NotFoundException('Resource not found');
    return true;
  }

  private findVisible(model: ScopeResourceModel, id: string): Promise<{ id: string } | null> {
    switch (model) {
      case 'Branch':
        return this.prisma.branch.findUnique({ where: { id }, select: { id: true } });
      case 'Employee':
        return this.prisma.employee.findUnique({ where: { id }, select: { id: true } });
      case 'FinancialAccount':
        return this.prisma.financialAccount.findUnique({ where: { id }, select: { id: true } });
      case 'JournalEntry':
        return this.prisma.journalEntry.findUnique({ where: { id }, select: { id: true } });
      case 'PayrollRun':
        return this.prisma.payrollRun.findUnique({ where: { id }, select: { id: true } });
      case 'User':
        return this.prisma.user.findUnique({ where: { id }, select: { id: true } });
      case 'Voucher':
        return this.prisma.voucher.findUnique({ where: { id }, select: { id: true } });
      case 'SalesInvoice':
        return this.prisma.salesInvoice.findUnique({ where: { id }, select: { id: true } });
      case 'PurchaseInvoice':
        return this.prisma.purchaseInvoice.findUnique({ where: { id }, select: { id: true } });
      case 'StockMovement':
        return this.prisma.stockMovement.findUnique({ where: { id }, select: { id: true } });
      case 'StockTransfer':
        return this.prisma.stockTransfer.findUnique({ where: { id }, select: { id: true } });
      case 'ApprovalRequest':
        return this.prisma.approvalRequest.findUnique({ where: { id }, select: { id: true } });
    }
  }
}
