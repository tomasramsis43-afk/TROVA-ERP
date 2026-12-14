import { ForbiddenException } from '@nestjs/common';
import { assertCanPostToBanks } from './bank-posting';

describe('assertCanPostToBanks', () => {
  it('lets cash-box only vouchers through without banks:post', () => {
    expect(() => assertCanPostToBanks(['CASHBOX', undefined], ['treasury:post'])).not.toThrow();
  });
  it('blocks any voucher touching a bank account without banks:post', () => {
    expect(() => assertCanPostToBanks(['CASHBOX', 'BANK'], ['treasury:post'])).toThrow(ForbiddenException);
    expect(() => assertCanPostToBanks(['BANK'], [])).toThrow(ForbiddenException);
  });
  it('allows bank vouchers with banks:post', () => {
    expect(() => assertCanPostToBanks(['BANK', 'BANK'], ['banks:post'])).not.toThrow();
  });
});
