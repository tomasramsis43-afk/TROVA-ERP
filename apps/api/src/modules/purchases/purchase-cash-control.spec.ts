import { ConflictException } from '@nestjs/common';
import { dec } from '@erp/accounting-engine';
import { PurchasesService } from './purchases.service';

/** Purchase cash payments must not bypass cashbox freezes, balance checks or the selected account. */
describe('purchase cashbox controls', () => {
  function service() {
    const finance = {
      lock: jest.fn().mockResolvedValue({ id: 'fa1', code: 'CB1', kind: 'CASHBOX', glAccountId: 'gl-cb' }),
      assertCanPay: jest.fn().mockResolvedValue(undefined),
    };
    return { svc: new PurchasesService({} as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any, finance as any), finance };
  }

  function amounts() {
    return { subtotal: dec('100'), vat: dec('0'), total: dec('100'), shipping: dec('10'), inventoryValue: dec('110') };
  }
  const credit = (l: any) => l.credit?.toFixed(2);

  it('rejects a closed day before posting', async () => {
    const { svc, finance } = service();
    const tx = {
      cashboxClosing: {
        findFirst: jest.fn().mockResolvedValue({ closingDate: new Date('2026-02-01T00:00:00.000Z'), financialAccount: { code: 'CB1' } }),
      },
    };
    await expect(svc['guardCashAccount'](tx as any, 'fa1', new Date('2026-01-31T00:00:00.000Z'))).rejects.toBeInstanceOf(ConflictException);
    expect(finance.lock).toHaveBeenCalledWith(tx, 'fa1');
  });

  it('books freight to the selected cashbox instead of the default cash account', async () => {
    const { svc } = service();
    const captured: any[] = [];
    const posting = { post: jest.fn(async (input: any) => { captured.push(input); return { entry: { id: 'e1' } }; }) };
    const accounts = { resolve: jest.fn().mockResolvedValue({
      CASH: 'gl-default-cash', PAYABLES: 'gl-ap', INVENTORY: 'gl-inv', VAT_RECEIVABLE: 'gl-vat', INVENTORY_ADJUSTMENT: 'gl-adj',
    }) };
    const svcWithMocks = new PurchasesService({} as any, {} as any, {} as any, posting as any, accounts as any, {} as any, {} as any, {} as any, {} as any);
    await svcWithMocks['postJournal'](
      {} as any, 'PURCHASE', 'pi1', 1, new Date('2026-02-02T00:00:00.000Z'),
      { paymentKind: 'CASH' } as any, 'gl-cb', amounts() as any, 's1', 'u1',
    );
    const lines = captured[0].lines;
    expect(lines.find((l: any) => l.accountId === 'gl-cb' && credit(l) === '10.00')).toBeDefined();
    expect(lines.some((l: any) => l.accountId === 'gl-default-cash')).toBe(false);
  });

  it('tags credit freight to the supplier so ageing stays in sync', async () => {
    const { svc } = service();
    const captured: any[] = [];
    const posting = { post: jest.fn(async (input: any) => { captured.push(input); return { entry: { id: 'e1' } }; }) };
    const accounts = { resolve: jest.fn().mockResolvedValue({
      CASH: 'gl-cash', PAYABLES: 'gl-ap', INVENTORY: 'gl-inv', VAT_RECEIVABLE: 'gl-vat', INVENTORY_ADJUSTMENT: 'gl-adj',
    }) };
    const svcWithMocks = new PurchasesService({} as any, {} as any, {} as any, posting as any, accounts as any, {} as any, {} as any, {} as any, {} as any);
    await svcWithMocks['postJournal'](
      {} as any, 'PURCHASE', 'pi2', 2, new Date('2026-02-02T00:00:00.000Z'),
      { paymentKind: 'CREDIT' } as any, undefined, amounts() as any, 's1', 'u1',
    );
    const freight = captured[0].lines.find((l: any) => credit(l) === '10.00');
    expect(freight).toMatchObject({ accountId: 'gl-ap', partyType: 'SUPPLIER', partyId: 's1' });
  });
});
