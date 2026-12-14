import { ForbiddenException } from '@nestjs/common';

export const BANK_POST_PERMISSION = 'banks:post';

/**
 * Moving money in or out of a BANK account needs the dedicated `banks:post` permission on top of the ordinary voucher
 * permissions. Cash boxes are unaffected, so representatives' custody collections and cash-box vouchers behave as before.
 */
export function assertCanPostToBanks(kinds: ReadonlyArray<string | undefined>, permissions: readonly string[]): void {
  if (kinds.some((k) => k === 'BANK') && !permissions.includes(BANK_POST_PERMISSION)) {
    throw new ForbiddenException(`Posting to a bank account requires the ${BANK_POST_PERMISSION} permission`);
  }
}
