/* eslint-disable @typescript-eslint/no-var-requires */
// Regression test for the production P3009 recovery path. The Prisma migration
// table has no `success` column; a failed attempt is simply unfinished.
const { isFailedMigration } = require('../../prisma/recover-failed-migration.js');

describe('migration recovery state detection', () => {
  it('detects the failed state (started, never finished or rolled back)', () => {
    expect(isFailedMigration({ migration_name: '0026_tenant_isolation', finished_at: null, rolled_back_at: null })).toBe(true);
  });

  it('does not treat a successfully applied migration as failed', () => {
    expect(isFailedMigration({ migration_name: '0026_tenant_isolation', finished_at: new Date(), rolled_back_at: null })).toBe(false);
  });

  it('does not re-resolve an already rolled-back migration', () => {
    expect(isFailedMigration({ migration_name: '0026_tenant_isolation', finished_at: null, rolled_back_at: new Date() })).toBe(false);
  });

  it('ignores a missing row', () => {
    expect(isFailedMigration(undefined)).toBe(false);
  });
});
