import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { assertCanManageRole, assertCanSetPermissions, isSystemAdmin } from '../../common/access-control';
import { CACHE_NAMESPACES } from '../../common/cache/cache.constants';
import { ReferenceCacheService } from '../../common/cache/reference-cache.service';
import { AuthUser } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../database/prisma.service';
import { YEAR_END_SOURCE } from '../accounting/year-end/year-end.service';
import { AuditService } from '../audit/audit.service';

export interface SettingInput {
  key: string;
  value: Prisma.InputJsonValue;
}

/** System settings, fiscal periods and role/permission administration. */
@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly cache: ReferenceCacheService,
  ) {}

  // ---- settings --------------------------------------------------------

  listSettings() {
    return this.prisma.setting.findMany({ orderBy: { key: 'asc' } });
  }

  async companyProfile() {
    const keys = ['company.nameAr', 'company.nameEn', 'company.address', 'company.phone', 'company.taxNumber', 'company.logo', 'vat.enabled', 'vat.rate'];
    const rows = await this.prisma.setting.findMany({ where: { key: { in: keys } } });
    const map = new Map(rows.map((r) => [r.key, r.value]));
    return {
      nameAr: String(map.get('company.nameAr') ?? ''),
      nameEn: String(map.get('company.nameEn') ?? ''),
      address: String(map.get('company.address') ?? ''),
      phone: String(map.get('company.phone') ?? ''),
      taxNumber: String(map.get('company.taxNumber') ?? ''),
      logo: String(map.get('company.logo') ?? ''),
      vatEnabled: map.get('vat.enabled') === true,
      vatRate: map.has('vat.rate') ? Number(map.get('vat.rate')) : 0.14,
    };
  }

  async updateSettings(items: SettingInput[], actorId: string) {
    if (items.length === 0) return [];
    for (const item of items) {
      if (!/^[A-Za-z0-9._-]{1,80}$/.test(item.key)) throw new BadRequestException(`Invalid setting key: ${item.key}`);
      // The approval thresholds are a control: they change only through the audited approval-policy endpoint.
      if (item.key.startsWith('approval.')) throw new BadRequestException('Approval settings are changed through PUT /treasury/approval-policy');
    }
    // Flags are strict booleans (the VAT switch is compared with === true, so the text "true" would silently
    // switch it off) and the VAT rate must be a fraction between 0 and 1.
    items = items.map((item) => {
      let value = item.value;
      if (item.key.endsWith('.enabled') && (value === 'true' || value === 'false')) value = value === 'true';
      if (item.key === 'vat.rate') {
        const rate = Number(value);
        if (value === '' || value === null || !Number.isFinite(rate) || rate < 0 || rate > 1) {
          throw new BadRequestException('vat.rate must be a number between 0 and 1');
        }
      }
      return { key: item.key, value };
    });
    // Settings are per organization. The tenant middleware also scopes reads, but the upsert
    // selector has to name the composite key explicitly.
    const organizationId = await this.prisma.tenantId();
    if (!organizationId) throw new BadRequestException('No organization context');
    const saved = await this.prisma.$transaction(
      items.map((i) =>
        this.prisma.setting.upsert({
          where: { organizationId_key: { organizationId, key: i.key } },
          update: { value: i.value },
          create: { key: i.key, value: i.value },
        }),
      ),
    );
    await this.audit.record({
      userId: actorId,
      action: 'UPDATE',
      entity: 'Setting',
      newData: { keys: items.map((i) => i.key) },
    });
    await this.cache.invalidate(CACHE_NAMESPACES.admin);
    return saved;
  }

  // ---- fiscal periods --------------------------------------------------

  listPeriods() {
    return this.prisma.fiscalPeriod.findMany({
      orderBy: { startDate: 'desc' },
      include: { _count: { select: { entries: true } } },
    });
  }

  async createPeriod(dto: { name: string; startDate: string; endDate: string }, actorId: string) {
    const startDate = new Date(`${dto.startDate.slice(0, 10)}T00:00:00.000Z`);
    const endDate = new Date(`${dto.endDate.slice(0, 10)}T00:00:00.000Z`);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) throw new BadRequestException('Invalid dates');
    if (startDate > endDate) throw new BadRequestException('The period starts after it ends');
    const organizationId = await this.prisma.tenantId();
    if (!organizationId) throw new BadRequestException('No organization context');
    const period = await this.prisma.$transaction(async (tx) => {
      // Serialize the overlap check per organization. A read-then-create without
      // this lock allows two concurrent requests to create overlapping periods.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(2, hashtext(${organizationId}))::text AS lock`;
      const overlap = await tx.fiscalPeriod.count({
        where: { startDate: { lte: endDate }, endDate: { gte: startDate } },
      });
      if (overlap) throw new ConflictException('This period overlaps an existing fiscal period');
      return tx.fiscalPeriod.create({ data: { name: dto.name, startDate, endDate } });
    });
    await this.audit.record({ userId: actorId, action: 'CREATE', entity: 'FiscalPeriod', entityId: period.id, newData: { name: period.name } });
    return period;
  }

  /** Renaming only. Opening and closing are dedicated, separately permissioned actions (see closePeriod / reopenPeriod). */
  async updatePeriod(id: string, dto: { name?: string }, actorId: string) {
    const existing = await this.prisma.fiscalPeriod.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Fiscal period not found');
    const period = await this.prisma.fiscalPeriod.update({ where: { id }, data: { ...(dto.name ? { name: dto.name } : {}) } });
    await this.audit.record({ userId: actorId, action: 'UPDATE', entity: 'FiscalPeriod', entityId: id, oldData: { name: existing.name }, newData: { name: period.name } });
    return period;
  }

  async closePeriod(id: string, actorId: string) {
    const period = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.fiscalPeriod.findUnique({ where: { id } });
      if (!existing) throw new NotFoundException('Fiscal period not found');

      // Use the same row lock as journal posting. This closes the race where a
      // posting passes its OPEN check while this method is checking for drafts.
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "FiscalPeriod"
        WHERE "id" = ${id} AND "organizationId" = ${existing.organizationId}
        FOR UPDATE`;
      if (!locked.length) throw new NotFoundException('Fiscal period not found');
      const current = await tx.fiscalPeriod.findUnique({ where: { id } });
      if (!current) throw new NotFoundException('Fiscal period not found');
      if (current.status === 'CLOSED') throw new ConflictException('The fiscal period is already closed');

      const drafts = await tx.journalEntry.count({ where: { periodId: id, status: 'DRAFT' } });
      if (drafts) throw new ConflictException(`Post or delete the ${drafts} draft entries in this period first`);
      const updated = await tx.fiscalPeriod.updateMany({
        where: { id, status: 'OPEN' },
        data: { status: 'CLOSED', closedAt: new Date(), closedById: actorId },
      });
      if (updated.count === 0) throw new ConflictException('The fiscal period is already closed');
      return tx.fiscalPeriod.findUniqueOrThrow({ where: { id } });
    });
    await this.audit.record({ userId: actorId, action: 'CLOSE_PERIOD', entity: 'FiscalPeriod', entityId: id, oldData: { status: 'OPEN' }, newData: { status: 'CLOSED' } });
    return period;
  }

  /**
   * Reopening a closed period is an exception, not a routine edit: it needs its own permission, a written reason,
   * and is refused while the year-end closing entries of the period stand, because reopening would let new postings
   * change figures that were already transferred to retained earnings. Reverse those entries first.
   */
  async reopenPeriod(id: string, reason: string, actorId: string) {
    const text = reason.trim();
    if (text.length < 10) throw new BadRequestException('A reopen reason of at least 10 characters is required');
    const period = await this.prisma.$transaction(async (tx) => {
      const initial = await tx.fiscalPeriod.findUnique({ where: { id } });
      if (!initial) throw new NotFoundException('Fiscal period not found');

      // Reopening must serialize with journal posting and period closure too.
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "FiscalPeriod"
        WHERE "id" = ${id} AND "organizationId" = ${initial.organizationId}
        FOR UPDATE`;
      if (!locked.length) throw new NotFoundException('Fiscal period not found');
      const current = await tx.fiscalPeriod.findUnique({ where: { id } });
      if (!current) throw new NotFoundException('Fiscal period not found');
      if (current.status !== 'CLOSED') throw new ConflictException('The fiscal period is not closed');

      const standing = await tx.journalEntry.count({
        where: { source: YEAR_END_SOURCE, sourceId: id, status: 'POSTED', reversal: { is: null } },
      });
      if (standing) throw new ConflictException('Reverse the year-end closing entries of this period before reopening it');
      const updated = await tx.fiscalPeriod.updateMany({
        where: { id, status: 'CLOSED' },
        data: { status: 'OPEN', reopenedAt: new Date(), reopenedById: actorId, reopenReason: text },
      });
      if (updated.count === 0) throw new ConflictException('The fiscal period is not closed');
      return tx.fiscalPeriod.findUniqueOrThrow({ where: { id } });
    });
    await this.audit.record({ userId: actorId, action: 'REOPEN_PERIOD', entity: 'FiscalPeriod', entityId: id, oldData: { status: 'CLOSED' }, newData: { status: 'OPEN', reason: text } });
    return period;
  }

  // ---- roles & permissions ---------------------------------------------

  listPermissions() {
    return this.prisma.permission.findMany({ orderBy: { code: 'asc' } });
  }

  async listRoles() {
    const roles = await this.prisma.role.findMany({
      orderBy: { code: 'asc' },
      include: {
        permissions: { select: { permission: { select: { code: true } } } },
        _count: { select: { users: true } },
      },
    });
    return roles.map((r) => ({
      id: r.id,
      code: r.code,
      nameAr: r.nameAr,
      nameEn: r.nameEn,
      isSystem: r.isSystem,
      userCount: r._count.users,
      permissionCodes: r.permissions.map((p) => p.permission.code).sort(),
    }));
  }

  async createRole(dto: { code: string; nameAr: string; nameEn: string; permissionCodes?: string[] }, actor: AuthUser) {
    if (!/^[A-Z][A-Z0-9_]{2,39}$/.test(dto.code)) throw new BadRequestException('Role code must be UPPER_SNAKE_CASE');
    if (dto.code === 'SYSTEM_ADMIN' && !isSystemAdmin(actor)) {
      throw new ForbiddenException('Only a system administrator can create the SYSTEM_ADMIN role');
    }
    // No privilege escalation: a role can never carry permissions its creator does not hold.
    assertCanSetPermissions(actor, dto.permissionCodes ?? []);
    if (await this.prisma.role.findUnique({ where: { code: dto.code } })) throw new ConflictException('Role code already exists');
    const permissionIds = await this.resolvePermissions(dto.permissionCodes ?? []);
    const role = await this.prisma.role.create({
      data: {
        code: dto.code,
        nameAr: dto.nameAr,
        nameEn: dto.nameEn,
        permissions: { create: permissionIds.map((permissionId) => ({ permissionId })) },
      },
    });
    await this.audit.record({ userId: actor.id, action: 'CREATE', entity: 'Role', entityId: role.id, newData: { code: role.code } });
    await this.cache.invalidate(CACHE_NAMESPACES.admin);
    return this.listRoles().then((rows) => rows.find((r) => r.id === role.id));
  }

  async updateRole(id: string, dto: { nameAr?: string; nameEn?: string; permissionCodes?: string[] }, actor: AuthUser) {
    const existing = await this.prisma.role.findUnique({
      where: { id },
      include: { permissions: { include: { permission: true } } },
    });
    if (!existing) throw new NotFoundException('Role not found');
    const current = { code: existing.code, permissions: existing.permissions.map((p) => p.permission.code) };
    assertCanManageRole(actor, current);
    if (existing.code === 'SYSTEM_ADMIN' && dto.permissionCodes) {
      throw new BadRequestException('The system administrator always keeps every permission');
    }
    if (dto.permissionCodes) assertCanSetPermissions(actor, dto.permissionCodes);
    const permissionIds = dto.permissionCodes ? await this.resolvePermissions(dto.permissionCodes) : null;
    await this.prisma.$transaction(async (tx) => {
      await tx.role.update({
        where: { id },
        data: { ...(dto.nameAr ? { nameAr: dto.nameAr } : {}), ...(dto.nameEn ? { nameEn: dto.nameEn } : {}) },
      });
      if (permissionIds) {
        await tx.rolePermission.deleteMany({ where: { roleId: id } });
        if (permissionIds.length) {
          await tx.rolePermission.createMany({ data: permissionIds.map((permissionId) => ({ roleId: id, permissionId })) });
        }
      }
    });
    await this.audit.record({
      userId: actor.id,
      action: 'UPDATE',
      entity: 'Role',
      entityId: id,
      oldData: { permissionCodes: existing.permissions.length },
      newData: {
        permissionCodes: dto.permissionCodes?.length ?? existing.permissions.length,
        // Who got which right is the point of auditing a role change, not just how many rights there are now.
        added: (dto.permissionCodes ?? []).filter((c) => !current.permissions.includes(c)),
        removed: dto.permissionCodes ? current.permissions.filter((c) => !dto.permissionCodes!.includes(c)) : [],
      },
    });
    await this.cache.invalidate(CACHE_NAMESPACES.admin);
    return this.listRoles().then((rows) => rows.find((r) => r.id === id));
  }

  private async resolvePermissions(codes: string[]): Promise<string[]> {
    const unique = [...new Set(codes)];
    if (unique.length === 0) return [];
    const found = await this.prisma.permission.findMany({ where: { code: { in: unique } }, select: { id: true, code: true } });
    if (found.length !== unique.length) {
      const missing = unique.filter((c) => !found.some((f) => f.code === c));
      throw new BadRequestException(`Unknown permissions: ${missing.join(', ')}`);
    }
    return found.map((f) => f.id);
  }
}
