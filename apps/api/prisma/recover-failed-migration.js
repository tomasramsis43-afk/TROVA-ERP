/* eslint-disable no-console */
// Prisma records a failed migration in _prisma_migrations. A failed migration is
// rolled back by PostgreSQL before Prisma records the failure, so the safe
// recovery is to mark that single attempt as rolled back and let
// `migrate deploy` apply the corrected migration file on the next start.
// Runs before every deploy; does nothing when the database is healthy.
const { PrismaClient } = require('@prisma/client');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

// 0032 failed in production (its backfill hit the posted-entry guard) and has been corrected, so it is always checked too.
const FAILED_MIGRATIONS = [
  ...new Set([...(process.env.RECOVER_MIGRATION_NAME ?? '0026_tenant_isolation').split(',').map((n) => n.trim()).filter(Boolean), '0032_branch_scope_finance_hr']),
];

/**
 * `_prisma_migrations` has no `success` column: an unfinished, un-rolled-back
 * row is the failed state. Keeping this as a pure function makes the production
 * recovery path unit-testable without a database.
 */
function isFailedMigration(row) {
  return !!row && !row.finished_at && !row.rolled_back_at;
}

async function main() {
  const prisma = new PrismaClient();
  try {
    // Any migration left in a failed state blocks every later deploy (Prisma P3009), so all of them are recovered,
    // not just the known names: each migration runs in one transaction, so a failed one changed nothing.
    const names = new Set(FAILED_MIGRATIONS);
    try {
      const failed = await prisma.$queryRawUnsafe(
        `SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NULL AND rolled_back_at IS NULL`,
      );
      for (const row of failed) names.add(row.migration_name);
    } catch (error) {
      console.log(`Migration recovery: could not list failed migrations (${error instanceof Error ? error.message : error}); using the known names.`);
    }
    for (const FAILED_MIGRATION of names) await recover(prisma, FAILED_MIGRATION);
  } finally {
    await prisma.$disconnect();
  }
}

async function recover(prisma, FAILED_MIGRATION) {
  try {
    // to_regclass returns NULL (not an error) on a fresh database.
    const tables = await prisma.$queryRawUnsafe(`SELECT to_regclass('_prisma_migrations')::text AS name`);
    if (!tables[0]?.name) {
      console.log('Migration recovery: migration history not present yet (fresh database).');
      return;
    }

    const rows = await prisma.$queryRawUnsafe(
      `SELECT migration_name, finished_at, rolled_back_at
         FROM "_prisma_migrations" WHERE migration_name = $1`,
      FAILED_MIGRATION,
    );
    if (!rows.some(isFailedMigration)) {
      console.log(`Migration recovery: ${FAILED_MIGRATION} is not in a failed state.`);
      return;
    }

    console.log(`Migration recovery: marking ${FAILED_MIGRATION} as rolled back so the corrected migration can be reapplied.`);
    execFileSync(
      'npx',
      [
        '--no-install',
        'prisma',
        'migrate',
        'resolve',
        '--rolled-back',
        FAILED_MIGRATION,
        '--schema',
        path.join(__dirname, 'schema.prisma'),
      ],
      { stdio: 'inherit', env: process.env, cwd: path.join(__dirname, '..') },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (error?.code === '42P01' || (message.includes('_prisma_migrations') && message.includes('does not exist'))) {
      console.log('Migration recovery: migration history not present yet (fresh database).');
      return;
    }
    throw error;
  }
}

module.exports = { isFailedMigration, main };

if (require.main === module) {
  main().catch((error) => {
    console.error('Migration recovery failed:', error);
    process.exit(1);
  });
}
