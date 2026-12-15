import { allPermissionCodes, ROLE_CODES } from '@erp/shared-types';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import { CHART_OF_ACCOUNTS, ROLE_NAMES, ROLE_PERMISSIONS } from './seed-data';

const prisma = new PrismaClient();

async function applySqlFiles(): Promise<void> {
  for (const file of ['immutability.sql', 'constraints.sql']) {
    const sql = readFileSync(join(__dirname, 'sql', file), 'utf8');
    // Statements are separated by "-- @@" markers; each runs as its own command.
    const statements = sql
      .split('-- @@')
      .map((x) => x.trim())
      .filter((x) => /\S/.test(x.replace(/^--.*$/gm, '')));
    for (const statement of statements) {
      await prisma.$executeRawUnsafe(statement);
    }
  }
}

async function seedAccessControl(): Promise<void> {
  const codes = allPermissionCodes();
  for (const code of codes) {
    await prisma.permission.upsert({ where: { code }, update: {}, create: { code } });
  }
  const permissions = await prisma.permission.findMany();
  const byCode = new Map(permissions.map((p) => [p.code, p.id]));

  for (const roleCode of ROLE_CODES) {
    const names = ROLE_NAMES[roleCode];
    const role = await prisma.role.upsert({
      where: { code: roleCode },
      update: { nameAr: names.ar, nameEn: names.en },
      create: { code: roleCode, nameAr: names.ar, nameEn: names.en, isSystem: true },
    });
    const wanted = [...new Set(ROLE_PERMISSIONS[roleCode])].map((c) => byCode.get(c)!).filter(Boolean);
    // Additive only: permissions an administrator removed from, or added to, a default role through the
    // roles screen must survive a redeploy, and a half-finished seed must never leave a role empty.
    await prisma.rolePermission.createMany({
      data: wanted.map((permissionId) => ({ roleId: role.id, permissionId })),
      skipDuplicates: true,
    });
  }
}

/** Always ensure a default branch and attach legacy rows; safe on every restart. */
async function seedMainBranch(): Promise<string> {
  const org = await prisma.organization.upsert({
    where: { slug: 'default' },
    update: { name: 'Default Organization', status: 'ACTIVE' },
    create: { name: 'Default Organization', slug: 'default', plan: 'FREE', status: 'ACTIVE' },
  });
  const branch = await prisma.branch.upsert({
    where: { code: 'MAIN' },
    update: { nameAr: 'الفرع الرئيسي', nameEn: 'Main Branch', isActive: true, organizationId: org.id },
    create: { code: 'MAIN', nameAr: 'الفرع الرئيسي', nameEn: 'Main Branch', organizationId: org.id },
  });
  await prisma.warehouse.updateMany({ where: { branchId: null }, data: { branchId: branch.id } });
  await prisma.user.updateMany({ where: { branchId: null }, data: { branchId: branch.id } });
  // A representative's custody cash box belongs to the branch of their van (else of their login); without it a
  // branch-restricted representative cannot see their own profile. Repairs custody boxes created without a branch.
  await prisma.$executeRaw`
    UPDATE "FinancialAccount" fa SET "branchId" = COALESCE(w."branchId", u."branchId")
    FROM "Representative" r
    LEFT JOIN "Vehicle" v ON v."id" = r."vehicleId"
    LEFT JOIN "Warehouse" w ON w."id" = v."warehouseId"
    LEFT JOIN "User" u ON u."id" = r."userId"
    WHERE fa."id" = r."financialAccountId" AND fa."branchId" IS NULL AND COALESCE(w."branchId", u."branchId") IS NOT NULL`;
  await prisma.user.updateMany({ where: { organizationId: null }, data: { organizationId: org.id } });
  await prisma.branch.updateMany({ where: { organizationId: null }, data: { organizationId: org.id } });
  return branch.id;
}

async function seedAdmin(): Promise<void> {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password || password.startsWith('CHANGE_ME')) {
    console.warn('SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set to real values; skipping admin user.');
    return;
  }
  const role = await prisma.role.findUniqueOrThrow({ where: { code: 'SYSTEM_ADMIN' } });
  const branch = await prisma.branch.findUniqueOrThrow({ where: { code: 'MAIN' } });
  const org = await prisma.organization.findUniqueOrThrow({ where: { slug: 'default' } });
  const portalRole = await prisma.role.upsert({
    where: { code: 'PORTAL_CUSTOMER' },
    update: {},
    create: { code: 'PORTAL_CUSTOMER', nameAr: 'عميل البوابة', nameEn: 'Portal customer', isSystem: false },
  });
  const perm = await prisma.permission.findUnique({ where: { code: 'portal:view' } });
  if (perm) {
    await prisma.rolePermission.upsert({ where: { roleId_permissionId: { roleId: portalRole.id, permissionId: perm.id } }, update: {}, create: { roleId: portalRole.id, permissionId: perm.id } });
  }
  // admin user upsert remains below
  // Normally an existing admin is left untouched (its password may have been changed after first login).
  // Set SEED_ADMIN_RESET=true for one deploy to force the password (and active flag) to the env values.
  const reset = process.env.SEED_ADMIN_RESET === 'true';
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.user.upsert({
    where: { email },
    update: reset ? { passwordHash, isActive: true } : {},
    // New admin users must belong to the default organization; otherwise the tenant
    // middleware cannot update lastLoginAt on the first successful login.
    create: { email, fullName: 'System Administrator', passwordHash, branchId: branch.id, organizationId: org.id },
  });
  if (reset) console.warn(`SEED_ADMIN_RESET=true: password reset for ${email}. Remove this variable afterwards.`);
  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: user.id, roleId: role.id } },
    update: {},
    create: { userId: user.id, roleId: role.id },
  });
}

async function seedCurrencyAndSettings(organizationId: string): Promise<void> {
  await prisma.currency.upsert({
    where: { code: 'EGP' },
    update: {},
    create: { code: 'EGP', nameAr: 'جنيه مصري', nameEn: 'Egyptian Pound', symbol: 'ج.م', decimals: 2, isBase: true },
  });
  const settings: Record<string, unknown> = {
    'vat.enabled': process.env.VAT_ENABLED === 'true',
    'vat.rate': process.env.VAT_RATE ?? '0.14',
    'inventory.valuationMethod': 'WEIGHTED_AVERAGE',
    'sales.discountApprovalThreshold': '0.05',
    'ui.defaultLocale': process.env.DEFAULT_LOCALE ?? 'ar',
  };
  for (const [key, value] of Object.entries(settings)) {
    await prisma.setting.upsert({
      where: { organizationId_key: { organizationId, key } },
      update: {},
      create: { key, value: value as never },
    });
  }
}

async function seedChartOfAccounts(): Promise<void> {
  const ids = new Map<string, string>();
  for (const a of CHART_OF_ACCOUNTS) {
    const normalBalance = a.type === 'ASSET' || a.type === 'EXPENSE' ? 'DEBIT' : 'CREDIT';
    const account = await prisma.account.upsert({
      where: { code: a.code },
      update: {},
      create: {
        code: a.code,
        nameAr: a.nameAr,
        nameEn: a.nameEn,
        type: a.type,
        normalBalance,
        isPostable: a.postable,
        parentId: a.parent ? ids.get(a.parent) : undefined,
      },
    });
    ids.set(a.code, account.id);
  }
}

async function seedMainCashbox(): Promise<void> {
  const gl = await prisma.account.findUniqueOrThrow({ where: { code: '1101' } });
  await prisma.financialAccount.upsert({
    where: { code: 'MAIN' },
    update: {},
    create: { code: 'MAIN', kind: 'CASHBOX', nameAr: 'الخزينة الرئيسية', nameEn: 'Main Cash Box', glAccountId: gl.id },
  });
}

async function seedFiscalPeriod(organizationId: string): Promise<void> {
  // The current and the next year, so postings keep working across New Year even if nobody redeploys in time.
  const thisYear = new Date().getUTCFullYear();
  for (const year of [thisYear, thisYear + 1]) {
    const startDate = new Date(Date.UTC(year, 0, 1));
    const endDate = new Date(Date.UTC(year, 11, 31));
    await prisma.fiscalPeriod.upsert({
      where: { organizationId_startDate_endDate: { organizationId, startDate, endDate } },
      update: {},
      create: { name: `FY ${year}`, startDate, endDate },
    });
  }
}

/**
 * Suggested 5-stage and 7-stage filter models, created once when an organization has none.
 * The intervals are common starting values; the owner changes them in Settings, Filters.
 */
async function seedFilterModels(): Promise<void> {
  if (await prisma.filterModel.count()) return;
  const five = [
    { nameAr: 'شمعة القطن (رواسب)', nameEn: 'Sediment (PP)', intervalMonths: 3 },
    { nameAr: 'شمعة الكربون الحبيبي', nameEn: 'Granular carbon (GAC)', intervalMonths: 6 },
    { nameAr: 'شمعة الكربون البلوك', nameEn: 'Carbon block (CTO)', intervalMonths: 6 },
    { nameAr: 'الممبرين', nameEn: 'RO membrane', intervalMonths: 24 },
    { nameAr: 'شمعة الكربون النهائية', nameEn: 'Post carbon', intervalMonths: 12 },
  ];
  const seven = [
    ...five,
    { nameAr: 'شمعة المعادن', nameEn: 'Mineral', intervalMonths: 12 },
    { nameAr: 'الشمعة القلوية', nameEn: 'Alkaline', intervalMonths: 12 },
  ];
  for (const [nameAr, nameEn, stages] of [['فلتر 5 مراحل', '5-stage filter', five], ['فلتر 7 مراحل', '7-stage filter', seven]] as const) {
    await prisma.filterModel.create({
      data: { nameAr, nameEn, stages: { create: stages.map((s, i) => ({ ...s, stageNo: i + 1 })) } },
    });
  }
}

// A fingerprint of everything the seed depends on. When it matches the stored one the seed is skipped,
// so a restart (for example waking a sleeping free-tier instance) does not repeat minutes of upserts.
function seedFingerprint(): string {
  const files = ['seed.ts', 'seed-data.ts'].map((f) => {
    try {
      return readFileSync(join(__dirname, f), 'utf8');
    } catch {
      return f; // compiled copies may not ship the sources; fall back to the file name
    }
  });
  const env = [process.env.SEED_ADMIN_EMAIL, process.env.SEED_ADMIN_RESET, process.env.SEED_ADMIN_PASSWORD, new Date().getUTCFullYear()];
  return createHash('sha256')
    .update(JSON.stringify([files, env, allPermissionCodes(), ROLE_CODES, ROLE_NAMES, ROLE_PERMISSIONS]))
    .digest('hex');
}

const FINGERPRINT_KEY = 'system.seedFingerprint';

async function main(): Promise<void> {
  const fingerprint = seedFingerprint();
  const stored = await prisma.setting.findFirst({ where: { key: FINGERPRINT_KEY } });
  if (stored && stored.value === fingerprint && process.env.SEED_FORCE !== 'true') {
    console.log('Seed already applied for this version, skipping');
    return;
  }
  await seedAccessControl();
  await seedMainBranch();
  // The default organization is created by seedMainBranch.
  const org = await prisma.organization.findUniqueOrThrow({ where: { slug: 'default' } });
  await seedAdmin();
  await seedCurrencyAndSettings(org.id);
  await seedChartOfAccounts();
  await seedMainCashbox();
  await seedFiscalPeriod(org.id);
  await seedFilterModels();
  await applySqlFiles();
  await prisma.setting.upsert({
    where: { organizationId_key: { organizationId: org.id, key: FINGERPRINT_KEY } },
    update: { value: fingerprint },
    create: { key: FINGERPRINT_KEY, value: fingerprint },
  });
  console.log('Seed completed');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
