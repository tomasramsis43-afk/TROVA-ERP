import 'reflect-metadata';
import { PERMISSIONS_KEY } from '../../common/decorators/auth.decorators';
import { TreasuryController } from './treasury.controller';

const permissions = (method: keyof TreasuryController): string[] =>
  Reflect.getMetadata(PERMISSIONS_KEY, (TreasuryController.prototype as any)[method]) ?? [];

/** Workflow permissions that were seeded but previously never checked on a route. */
describe('treasury workflow permissions', () => {
  it.each([
    ['createVoucher', 'treasury:post'],
    ['cancelVoucher', 'treasury:reverse'],
    ['closeDay', 'treasury:post'],
    ['reopenDay', 'treasury:reverse'],
    ['previewClosing', 'treasury:review'],
    ['settleCheque', 'cheques:deposit'],
    ['settleCheque', 'cheques:clear'],
    ['bounceCheque', 'cheques:bounce'],
    ['reconcile', 'banks:reconcile'],
    ['approveRequest', 'treasury:approve'],
    ['rejectRequest', 'treasury:approve'],
    ['updateApprovalPolicy', 'settings:update'],
    ['updateApprovalPolicy', 'treasury:approve'],
  ] as const)('requires %s to include %s', (method, code) => {
    expect(permissions(method)).toContain(code);
  });
});
