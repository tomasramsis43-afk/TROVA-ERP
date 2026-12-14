import 'reflect-metadata';
import { PERMISSIONS_KEY } from '../../common/decorators/auth.decorators';
import { AdminController } from './admin.controller';

const permissions = (method: keyof AdminController): string[] =>
  Reflect.getMetadata(PERMISSIONS_KEY, (AdminController.prototype as any)[method]) ?? [];

describe('fiscal period close / reopen permissions', () => {
  it('closing needs finance:close_period and reopening needs finance:reopen_period', () => {
    expect(permissions('closePeriod')).toContain('finance:close_period');
    expect(permissions('reopenPeriod')).toContain('finance:reopen_period');
  });

  it('the rename endpoint no longer needs (or grants) any period state change', () => {
    expect(permissions('updatePeriod')).not.toContain('finance:close_period');
  });
});
