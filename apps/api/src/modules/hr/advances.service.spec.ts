import { AdvancesService } from './advances.service';

describe('AdvancesService payroll period coordination', () => {
  function setup(payrollExists: boolean) {
    const events: string[] = [];
    const tx = {
      employeeAdvance: {
        findUnique: jest.fn(async () => { events.push('check-idempotency'); return null; }),
        create: jest.fn(async () => { events.push('create-advance'); return { id: 'advance-1', employeeId: 'employee-1', amount: '100.00' }; }),
      },
      employee: {
        findUnique: jest.fn(async () => { events.push('read-employee'); return { id: 'employee-1', code: 'E-1', organizationId: 'org-1', isActive: true }; }),
      },
      payrollRun: {
        findFirst: jest.fn(async () => { events.push('check-payroll'); return payrollExists ? { id: 'payroll-1' } : null; }),
      },
      $queryRaw: jest.fn(async () => { events.push('lock-payroll-period'); return [{ locked: 1 }]; }),
    };
    const prisma = { $transaction: jest.fn(async (cb: any) => cb(tx)) } as any;
    const vouchers = {
      createWithinTransaction: jest.fn(async () => {
        events.push('create-voucher');
        return { voucher: { id: 'voucher-1', voucherDate: new Date('2026-05-15T00:00:00.000Z') }, created: true };
      }),
      recordCreationAudit: jest.fn(),
    } as any;
    const accounts = { resolve: jest.fn().mockResolvedValue({ EMPLOYEE_ADVANCES: 'employee-advances-account' }) } as any;
    const audit = { record: jest.fn().mockResolvedValue(undefined) } as any;
    return {
      service: new AdvancesService(prisma, vouchers, accounts, audit),
      tx, vouchers, events,
    };
  }

  const dto = {
    idempotencyKey: 'advance-idempotency-1',
    employeeId: 'employee-1',
    amount: '100.00',
    monthlyDeduction: '25.00',
    date: '2026-05-15',
    financialAccountId: 'financial-account-1',
  };

  it('locks the payroll period before creating a dated advance', async () => {
    const { service, events, vouchers } = setup(false);
    await service.create(dto, 'user-1');
    expect(events).toEqual([
      'check-idempotency', 'read-employee', 'lock-payroll-period', 'check-payroll', 'create-voucher', 'create-advance',
    ]);
    expect(vouchers.createWithinTransaction).toHaveBeenCalledTimes(1);
  });

  it('rejects a backdated advance when that month payroll already exists', async () => {
    const { service, events, vouchers } = setup(true);
    await expect(service.create(dto, 'user-1')).rejects.toThrow('Cannot create an advance dated in a month whose payroll has already been run');
    expect(events).toEqual(['check-idempotency', 'read-employee', 'lock-payroll-period', 'check-payroll']);
    expect(vouchers.createWithinTransaction).not.toHaveBeenCalled();
  });
});
