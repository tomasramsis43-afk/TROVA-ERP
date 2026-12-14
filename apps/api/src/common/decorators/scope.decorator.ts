import { SetMetadata } from '@nestjs/common';

export const SCOPE_RESOURCE_KEY = 'scopeResource';

/** Prisma models whose `:id` routes must be checked against the caller's tenant/branch scope. */
export type ScopeResourceModel =
  | 'ApprovalRequest'
  | 'Branch'
  | 'Employee'
  | 'FinancialAccount'
  | 'JournalEntry'
  | 'PayrollRun'
  | 'PurchaseInvoice'
  | 'SalesInvoice'
  | 'StockMovement'
  | 'StockTransfer'
  | 'User'
  | 'Voucher';

/**
 * Marks a detail route as tenant/branch scoped.
 *
 * The matching guard runs before PermissionsGuard, so a record outside the caller's
 * scope answers 404 instead of the 403 that a missing module permission would produce.
 */
export const ScopeResource = (model: ScopeResourceModel) => SetMetadata(SCOPE_RESOURCE_KEY, model);
