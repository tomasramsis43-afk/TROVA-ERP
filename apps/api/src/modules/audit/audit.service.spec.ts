import { requestStorage } from '../../common/observability/request-context';
import { AuditService } from './audit.service';

describe('AuditService request context', () => {
  it('fills IP and user-agent from the request when the caller omits them', async () => {
    const prisma = { auditLog: { create: jest.fn().mockResolvedValue({}) } } as any;
    await requestStorage.run({ requestId: 'req-1', ip: '203.0.113.5', userAgent: 'jest' }, () =>
      new AuditService(prisma).record({ action: 'CREATE', entity: 'Product', entityId: 'p1' }),
    );
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ ip: '203.0.113.5', userAgent: 'jest', entityId: 'p1' }),
    });
  });

  it('keeps explicitly supplied client information', async () => {
    const prisma = { auditLog: { create: jest.fn().mockResolvedValue({}) } } as any;
    await requestStorage.run({ requestId: 'req-2', ip: '203.0.113.5', userAgent: 'jest' }, () =>
      new AuditService(prisma).record({ action: 'LOGIN', entity: 'User', ip: '198.51.100.2', userAgent: 'browser' }),
    );
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ ip: '198.51.100.2', userAgent: 'browser' }),
    });
  });
});
