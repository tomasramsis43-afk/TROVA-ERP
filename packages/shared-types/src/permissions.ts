/**
 * Permission codes use the format `<resource>:<action>`.
 * Shared between API (enforcement) and web/mobile (UI visibility).
 */
export const RESOURCES = [
  'users',
  'roles',
  'accounting',
  'customers',
  'crm',
  'suppliers',
  'products',
  'inventory',
  'sales',
  'purchases',
  'treasury',
  'banks',
  'cheques',
  'representatives',
  'vehicles',
  'routes',
  'visit_plans',
  'filters',
  'contracts',
  'hr',
  'reports',
  'settings',
  'audit',
  'branches',
  'portal',
  'ecommerce',
  'whatsapp',
  'ai',
  'organizations',
] as const;

export const ACTIONS = [
  'view',
  'create',
  'update',
  'delete',
  'approve',
  'cancel',
] as const;

/** Special, sensitive permissions that are not plain CRUD. */
export const SPECIAL_PERMISSIONS = [
  'sales:discount',
  'sales:edit_price',
  'sales:credit_sale',
  'sales:override_credit_limit',
  'sales:approve_return',
  'sales:approve_discount',
  'accounting:adjust_balance',
  'inventory:override_negative',
  'reports:view_all',
  'routes:log_visit',
  // Installment contracts: collecting payments, rescheduling, and early termination.
  'contracts:collect',
  'contracts:adjust',
  'contracts:terminate',
  // Sign a contract from the field app: always as themselves, from their van, down payment into their custody.
  'contracts:sign_in_field',
  // Financial workflow permissions (not plain CRUD).
  'finance:view',
  'finance:create',
  'finance:update',
  'finance:approve',
  'finance:post',
  'finance:cancel',
  'finance:reverse',
  'finance:export',
  'finance:close_period',
  'finance:reopen_period',
  'treasury:review',
  'treasury:post',
  'treasury:reverse',
  'banks:reconcile',
  'banks:post',
  'cheques:deposit',
  'cheques:clear',
  'cheques:bounce',
] as const;

export type Resource = (typeof RESOURCES)[number];
export type Action = (typeof ACTIONS)[number];
export type PermissionCode = `${Resource}:${Action}` | (typeof SPECIAL_PERMISSIONS)[number];

export function allPermissionCodes(): PermissionCode[] {
  const crud = RESOURCES.flatMap((r) => ACTIONS.map((a) => `${r}:${a}` as PermissionCode));
  return [...crud, ...SPECIAL_PERMISSIONS];
}

export const ROLE_CODES = [
  'SYSTEM_ADMIN',
  'GENERAL_MANAGER',
  'ACCOUNTANT',
  'WAREHOUSE_KEEPER',
  'SALES_MANAGER',
  'PURCHASING_MANAGER',
  'CUSTOMER_SERVICE',
  'REPRESENTATIVE',
  'HR',
] as const;

export type RoleCode = (typeof ROLE_CODES)[number];
