import { ForbiddenException } from '@nestjs/common';
import { AuthUser } from './decorators/auth.decorators';

/**
 * Guards against privilege escalation.
 *
 * Roles and permissions are global rows, so without these checks any user holding
 * `users:create`, `roles:create` or `roles:update` could hand out (or grant themselves)
 * SYSTEM_ADMIN — which also unlocks the cross-tenant read header.
 *
 * The rule is simple and monotonic: an actor may never grant a permission it does not
 * hold itself, and only a system administrator may touch the system administrator role.
 */

export const SYSTEM_ADMIN_ROLE = 'SYSTEM_ADMIN';

export interface RoleWithPermissions {
  code: string;
  permissions: string[];
}

export function isSystemAdmin(actor: Pick<AuthUser, 'roles'>): boolean {
  return actor.roles.includes(SYSTEM_ADMIN_ROLE);
}

/** Permission codes the actor does not hold. */
export function missingPermissions(actor: Pick<AuthUser, 'permissions'>, codes: readonly string[]): string[] {
  const held = new Set(actor.permissions);
  return [...new Set(codes)].filter((code) => !held.has(code));
}

/** True when the actor is allowed to hand the given role set to somebody else. */
export function canAssignRoles(actor: AuthUser, roles: readonly RoleWithPermissions[]): boolean {
  if (roles.some((r) => r.code === SYSTEM_ADMIN_ROLE) && !isSystemAdmin(actor)) return false;
  if (isSystemAdmin(actor)) return true;
  return missingPermissions(actor, roles.flatMap((r) => r.permissions)).length === 0;
}

export function assertCanAssignRoles(actor: AuthUser, roles: readonly RoleWithPermissions[]): void {
  if (roles.some((r) => r.code === SYSTEM_ADMIN_ROLE) && !isSystemAdmin(actor)) {
    throw new ForbiddenException('Only a system administrator can assign the SYSTEM_ADMIN role');
  }
  if (isSystemAdmin(actor)) return;
  const missing = missingPermissions(actor, roles.flatMap((r) => r.permissions));
  if (missing.length > 0) {
    throw new ForbiddenException(`Cannot grant permissions you do not hold: ${missing.slice(0, 5).join(', ')}`);
  }
}

/**
 * True when the actor may edit this role (name and permission set).
 * A non-admin can only edit a role whose current permissions are a subset of their own,
 * and may only leave it with permissions they also hold.
 */
export function canManageRole(actor: AuthUser, role: RoleWithPermissions): boolean {
  if (role.code === SYSTEM_ADMIN_ROLE) return isSystemAdmin(actor);
  if (isSystemAdmin(actor)) return true;
  return missingPermissions(actor, role.permissions).length === 0;
}

export function assertCanManageRole(actor: AuthUser, role: RoleWithPermissions): void {
  if (role.code === SYSTEM_ADMIN_ROLE && !isSystemAdmin(actor)) {
    throw new ForbiddenException('Only a system administrator can modify the SYSTEM_ADMIN role');
  }
  if (canManageRole(actor, role)) return;
  throw new ForbiddenException('Cannot modify a role that carries permissions you do not hold');
}

/** Permission codes a role change is allowed to introduce. */
export function assertCanSetPermissions(actor: AuthUser, codes: readonly string[]): void {
  if (isSystemAdmin(actor)) return;
  const missing = missingPermissions(actor, codes);
  if (missing.length > 0) {
    throw new ForbiddenException(`Cannot grant permissions you do not hold: ${missing.slice(0, 5).join(', ')}`);
  }
}
