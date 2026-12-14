import { ForbiddenException } from '@nestjs/common';
import { currentTenant, tenantStorage, withOrganizationScope } from './tenant-context';

describe('withOrganizationScope', () => {
  it('retains the selected organization while removing branch and cross-tenant bypass', () => {
    const scoped = tenantStorage.run(
      { organizationId: 'org-a', bypass: true, branchId: 'branch-a' },
      () => withOrganizationScope('org-a', () => currentTenant()),
    );
    expect(scoped).toEqual({ organizationId: 'org-a', bypass: false, branchId: null });
  });

  it('refuses an organization-wide operation without a selected tenant in bypass mode', () => {
    expect(() =>
      tenantStorage.run(
        { organizationId: null, bypass: true, branchId: null },
        () => withOrganizationScope(null, () => true),
      ),
    ).toThrow(ForbiddenException);
  });
});
