import { ConflictException } from '@nestjs/common';
import { SalesService } from './sales.service';

/** Cash sales and returns must obey the same cashbox controls as treasury vouchers. */
describe('sales cashbox controls', () => {
  function service() {
    const finance = {
      lock: jest.fn().mockResolvedValue({ id: 'fa1', code: 'CB1', kind: 'CASHBOX', glAccountId: 'gl-cb' }),
      assertCanPay: jest.fn().mockResolvedValue(undefined),
    };
    return { svc: new SalesService({} as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any, finance as any), finance };
  }

  it('locks the cashbox and rejects a closed day before posting', async () => {
    const { svc, finance } = service();
    const tx = {
      cashboxClosing: {
        findFirst: jest.fn().mockResolvedValue({ closingDate: new Date('2026-02-01T00:00:00.000Z'), financialAccount: { code: 'CB1' } }),
      },
    };
    await expect(svc['guardCashAccount'](tx as any, 'fa1', new Date('2026-01-31T00:00:00.000Z'))).rejects.toBeInstanceOf(ConflictException);
    expect(finance.lock).toHaveBeenCalledWith(tx, 'fa1');
    expect(tx.cashboxClosing.findFirst).toHaveBeenCalled();
  });

  it('allows a day after the last closing', async () => {
    const { svc } = service();
    const tx = { cashboxClosing: { findFirst: jest.fn().mockResolvedValue(null) } };
    await expect(svc['guardCashAccount'](tx as any, 'fa1', new Date('2026-02-02T00:00:00.000Z'))).resolves.toMatchObject({ id: 'fa1' });
  });
});
