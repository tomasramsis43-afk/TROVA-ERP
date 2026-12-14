import { allPermissionCodes } from '@erp/shared-types';
import { ROLE_PERMISSIONS } from '../../prisma/seed-data';

describe('financial permissions', () => {
  it('defines the financial workflow permissions in the shared catalogue', () => {
    const codes = allPermissionCodes();
    const expected = [
      'finance:view', 'finance:create', 'finance:update', 'finance:approve',
      'finance:post', 'finance:cancel', 'finance:reverse', 'finance:export',
      'finance:close_period', 'finance:reopen_period',
      'treasury:review', 'treasury:post', 'treasury:reverse',
      'banks:reconcile', 'banks:post',
      'cheques:deposit', 'cheques:clear', 'cheques:bounce',
    ];
    expect(expected.every((code) => codes.includes(code as never))).toBe(true);
  });

  it('gives accountants posting and reconciliation rights without period reopening', () => {
    const accountant = ROLE_PERMISSIONS.ACCOUNTANT;
    expect(accountant).toContain('finance:post');
    expect(accountant).toContain('finance:reverse');
    expect(accountant).toContain('banks:reconcile');
    expect(accountant).toContain('treasury:post');
    expect(accountant).not.toContain('finance:reopen_period');
  });

  it('lets accountants close a fiscal period but only managers and administrators reopen one', () => {
    expect(ROLE_PERMISSIONS.ACCOUNTANT).toContain('finance:close_period');
    expect(ROLE_PERMISSIONS.GENERAL_MANAGER).toContain('finance:reopen_period');
    expect(ROLE_PERMISSIONS.SYSTEM_ADMIN).toContain('finance:reopen_period');
  });

  it('gives the system administrator every financial permission', () => {
    const codes = allPermissionCodes();
    expect(codes.every((code) => ROLE_PERMISSIONS.SYSTEM_ADMIN.includes(code))).toBe(true);
  });
});
