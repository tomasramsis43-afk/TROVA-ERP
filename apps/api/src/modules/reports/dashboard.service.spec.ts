import { ForbiddenException } from '@nestjs/common';
import { DashboardService } from './dashboard.service';

describe('DashboardService branch filters', () => {
  it('rejects a branch-scoped user requesting another branch before querying dashboard data', async () => {
    const prisma = {
      branchId: jest.fn().mockReturnValue('assigned-branch'),
      tenantId: jest.fn().mockResolvedValue('organization-1'),
    } as any;
    const service = new DashboardService(prisma);

    await expect(service.summary({ days: 14, branchId: 'other-branch' } as any))
      .rejects.toBeInstanceOf(ForbiddenException);

    expect(prisma.branchId).toHaveBeenCalledTimes(1);
  });
});
