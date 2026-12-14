/* eslint-disable no-console */
// `prisma migrate deploy` takes a session-level advisory lock. Neon's pooled endpoint
// (host contains "-pooler", PgBouncer in transaction mode) cannot hold session locks reliably,
// so the lock times out with P1002 and the deploy crash-loops. Migrations therefore run on the
// direct endpoint: DIRECT_URL if set, otherwise DATABASE_URL with "-pooler" removed from the host.
// The running app keeps using the pooled DATABASE_URL.
const { spawnSync } = require('node:child_process');

const PRISMA_MIGRATE_LOCK_ID = 72707369; // the key Prisma Migrate passes to pg_advisory_lock
const STALE_AFTER_SECONDS = 300;

function directUrl(env) {
  if (env.DIRECT_URL) return env.DIRECT_URL;
  return (env.DATABASE_URL ?? '').replace(/-pooler(?=\.)/, '');
}

/**
 * Opt-in (RELEASE_MIGRATION_LOCK=1): a migration session that was abandoned (e.g. its deploy was killed)
 * can keep the advisory lock and make every later start fail with P1002. Report whoever holds the lock and
 * terminate holders older than STALE_AFTER_SECONDS. Each migration is one transaction, so terminating a
 * stuck one rolls it back and changes nothing.
 */
async function releaseStaleLock(url) {
  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient({ datasources: { db: { url } } });
  try {
    const holders = await prisma.$queryRawUnsafe(
      `SELECT a.pid, a.state, a.wait_event_type, a.wait_event,
              EXTRACT(EPOCH FROM (now() - a.backend_start))::int AS age_s,
              left(a.query, 120) AS query
         FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid
        WHERE l.locktype = 'advisory' AND l.classid = 0 AND l.objid = ${PRISMA_MIGRATE_LOCK_ID}
          AND l.granted AND a.pid <> pg_backend_pid()`,
    );
    if (holders.length === 0) console.log('Migration lock: no session holds it.');
    for (const h of holders) {
      console.log(`Migration lock held by pid ${h.pid} state=${h.state} wait=${h.wait_event_type}/${h.wait_event} age=${h.age_s}s query=${JSON.stringify(h.query)}`);
      if (h.age_s > STALE_AFTER_SECONDS) {
        const r = await prisma.$queryRawUnsafe(`SELECT pg_terminate_backend(${Number(h.pid)}) AS terminated`);
        console.log(`Migration lock: terminated pid ${h.pid} -> ${JSON.stringify(r)}`);
      } else {
        console.log(`Migration lock: pid ${h.pid} is younger than ${STALE_AFTER_SECONDS}s, leaving it.`);
      }
    }
  } catch (error) {
    console.log(`Migration lock: check failed (${error instanceof Error ? error.message : error}); continuing.`);
  } finally {
    await prisma.$disconnect();
  }
}

async function main() {
  const url = directUrl(process.env);
  try {
    console.log(`Migrations: connecting to ${new URL(url).host}`);
  } catch {
    console.log('Migrations: could not parse the database URL; passing it through unchanged.');
  }
  if (process.env.RELEASE_MIGRATION_LOCK === '1') await releaseStaleLock(url);
  const result = spawnSync('npx', ['--no-install', 'prisma', 'migrate', 'deploy'], {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: url },
  });
  process.exit(result.status ?? 1);
}

if (require.main === module) void main();

module.exports = { directUrl };
