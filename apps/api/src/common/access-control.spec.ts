import { ForbiddenException } from '@nestjs/common';
import {
  assertCanAssignRoles,
  assertCanManageRole,
  assertCanSetPermissions,
  canAssignRoles,
  canManageRole,
  isSystemAdmin,
  missingPermissions,
} from './access-control';
import { AuthUser } from './decorators/auth.decorators';

const actor = (roles: string[], permissions: string[]): AuthUser => ({
  id: 'u1',
  email: 'u@example.com',
  roles,
  permissions,
  branchId: null,
  organizationId: 'org-1',
});

describe('privilege escalation guards', () => {
  it('detects missing permissions', () => {
    expect(missingPermissions(actor([], ['a', 'b']), ['a', 'c', 'c'])).toEqual(['c']);
  });

  it('only a system administrator may assign SYSTEM_ADMIN', () => {
    const manager = actor(['GENERAL_MANAGER'], ['users:create', 'sales:view']);
    const adminRole = { code: 'SYSTEM_ADMIN', permissions: ['users:create'] };
    expect(canAssignRoles(manager, [adminRole])).toBe(false);
    expect(() => assertCanAssignRoles(manager, [adminRole])).toThrow(ForbiddenException);
    expect(canAssignRoles(actor(['SYSTEM_ADMIN'], ['users:create']), [adminRole])).toBe(true);
  });

  it('refuses to grant a role that carries permissions the actor does not hold', () => {
    const hr = actor(['HR'], ['users:create', 'hr:view']);
    const accountant = { code: 'ACCOUNTANT', permissions: ['accounting:view', 'accounting:create'] };
    expect(canAssignRoles(hr, [accountant])).toBe(false);
    expect(() => assertCanAssignRoles(hr, [accountant])).toThrow(/Cannot grant permissions/);
    expect(canAssignRoles(actor(['SYSTEM_ADMIN'], []), [accountant])).toBe(true);
  });

  it('allows assigning roles whose permissions are a subset of the actor permissions', () => {
    const manager = actor(['GENERAL_MANAGER'], ['sales:view', 'sales:create']);
    expect(canAssignRoles(manager, [{ code: 'SALES_MANAGER', permissions: ['sales:view'] }])).toBe(true);
  });

  it('a non-admin cannot edit a role more powerful than themselves', () => {
    const hr = actor(['HR'], ['roles:update', 'hr:view']);
    expect(canManageRole(hr, { code: 'ACCOUNTANT', permissions: ['accounting:view'] })).toBe(false);
    expect(() => assertCanManageRole(hr, { code: 'ACCOUNTANT', permissions: ['accounting:view'] })).toThrow(ForbiddenException);
  });

  it('nobody but a system administrator can touch the SYSTEM_ADMIN role', () => {
    const manager = actor(['GENERAL_MANAGER'], ['roles:update', 'users:create']);
    expect(canManageRole(manager, { code: 'SYSTEM_ADMIN', permissions: ['users:create'] })).toBe(false);
    expect(canManageRole(actor(['SYSTEM_ADMIN'], []), { code: 'SYSTEM_ADMIN', permissions: [] })).toBe(true);
  });

  it('refuses to add permissions the actor does not hold', () => {
    const hr = actor(['HR'], ['roles:update', 'hr:view']);
    expect(() => assertCanSetPermissions(hr, ['hr:view', 'accounting:approve'])).toThrow(/Cannot grant permissions/);
    expect(() => assertCanSetPermissions(hr, ['hr:view'])).not.toThrow();
    expect(() => assertCanSetPermissions(actor(['SYSTEM_ADMIN'], []), ['accounting:approve'])).not.toThrow();
  });

  it('recognises the system administrator role', () => {
    expect(isSystemAdmin(actor(['SYSTEM_ADMIN'], []))).toBe(true);
    expect(isSystemAdmin(actor(['GENERAL_MANAGER'], []))).toBe(false);
  });
});
