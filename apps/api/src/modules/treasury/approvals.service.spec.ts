import { ConflictException, ForbiddenException } from '@nestjs/common';
import { ApprovalsService } from './approvals.service';

jest.mock('@prisma/client', () => ({
  PrismaClient: class {},
  Prisma: { PrismaClientKnownRequestError: class extends Error { code = ''; }, sql: () => ({}), join: () => ({}), raw: () => ({}), empty: {} },
}));

const payload = { idempotencyKey: 'key-0001-abcd', type: 'PAYMENT', date: '2026-11-29', amount: '75000.00', financialAccountId: 'fa-1', description: 'Supplier payment' };

function setup(request: Record<string, unknown> | null) {
  const store: { current: Record<string, unknown> | null } = { current: request };
  const prisma = {
    approvalRequest: {
      findUnique: jest.fn(async () => store.current),
      updateMany: jest.fn(async ({ where, data }: any) => {
        if (!store.current || store.current.status !== where.status) return { count: 0 };
        store.current = { ...store.current, ...data };
        return { count: 1 };
      }),
    },
  };
  const vouchers = { create: jest.fn(async () => ({ id: 'voucher-1' })), validateShape: jest.fn() };
  const audit = { record: jest.fn(async () => undefined) };
  return { svc: new ApprovalsService(prisma as any, vouchers as any, audit as any), vouchers, audit, store };
}

const pending = { id: 'r1', number: 7, kind: 'VOUCHER', status: 'PENDING', requestedById: 'maker', payload };

describe('ApprovalsService (maker-checker)', () => {
  it('refuses to let the requester approve their own request, and moves no money', async () => {
    const { svc, vouchers } = setup({ ...pending });
    await expect(svc.approve('r1', 'maker')).rejects.toBeInstanceOf(ForbiddenException);
    expect(vouchers.create).not.toHaveBeenCalled();
  });

  it('a different approver releases the voucher, attributed to the requester, and the request is closed', async () => {
    const { svc, vouchers, store } = setup({ ...pending });
    const r = await svc.approve('r1', 'checker');
    expect(vouchers.create).toHaveBeenCalledWith(payload, 'maker');
    expect(r.status).toBe('APPROVED');
    expect(store.current).toMatchObject({ decidedById: 'checker', resultId: 'voucher-1' });
  });

  it('a decided request cannot be approved again', async () => {
    const { svc, vouchers } = setup({ ...pending, status: 'APPROVED' });
    await expect(svc.approve('r1', 'checker')).rejects.toBeInstanceOf(ConflictException);
    expect(vouchers.create).not.toHaveBeenCalled();
  });

  it('rejecting records who and why, and a rejected request stays rejected', async () => {
    const { svc, store } = setup({ ...pending });
    await svc.reject('r1', 'Wrong supplier', 'checker');
    expect(store.current).toMatchObject({ status: 'REJECTED', decidedById: 'checker', decisionNote: 'Wrong supplier' });
    await expect(svc.reject('r1', 'again please', 'checker')).rejects.toBeInstanceOf(ConflictException);
  });
});
