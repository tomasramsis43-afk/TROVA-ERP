import 'reflect-metadata';
import { SyncOpType } from './dto/sync.dto';
import { missingPermission } from './sync-permissions';

describe('missingPermission', () => {
  it('requires routes:log_visit for visits', () => {
    expect(missingPermission(SyncOpType.VISIT, ['sales:create'])).toBe('routes:log_visit');
    expect(missingPermission(SyncOpType.VISIT, ['sales:create', 'routes:log_visit'])).toBeNull();
  });

  it('adds nothing for the other operation types, so the standard representative role keeps working', () => {
    const repRole = ['sales:create', 'sales:view', 'routes:log_visit', 'sales:credit_sale'];
    for (const type of [SyncOpType.SALE, SyncOpType.RETURN, SyncOpType.COLLECTION, SyncOpType.EXPENSE, SyncOpType.CUSTOMER]) {
      expect(missingPermission(type, repRole)).toBeNull();
    }
  });
});
