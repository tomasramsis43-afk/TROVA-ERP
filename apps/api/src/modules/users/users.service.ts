import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { assertCanAssignRoles, isSystemAdmin, missingPermissions, RoleWithPermissions } from '../../common/access-control';
import { AuthUser, branchScope } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../database/prisma.service';
import { tenantStorage } from '../../database/tenant-context';
import { AuditService } from '../audit/audit.service';
import { AuthService } from '../auth/auth.service';
import { CreateUserDto, ReasonDto, UpdateUserDto, UpdateUserRolesDto } from './users.dto';

const PUBLIC_SELECT = {
  id: true,
  email: true,
  fullName: true,
  isActive: true,
  locale: true,
  lastLoginAt: true,
  branchId: true,
  partyType: true,
  partyId: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
  branch: { select: { id: true, code: true, nameAr: true, nameEn: true } },
  roles: { select: { role: { select: { code: true, nameAr: true, nameEn: true } } } },
} as const;

interface TargetUser {
  id: string;
  email: string;
  fullName: string;
  locale: string;
  isActive: boolean;
  deletedAt: Date | null;
  updatedAt: Date;
  branchId: string | null;
  partyType: string | null;
  partyId: string | null;
  roles: { role: { code: string; permissions?: { permission: { code: string } }[] } }[];
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly auth: AuthService,
  ) {}

  /** Email is globally unique, so ownership checks must not hide a duplicate in another tenant. */
  private withoutTenant<T>(work: () => Promise<T>): Promise<T> {
    return tenantStorage.run({ organizationId: null, bypass: true }, async () => work());
  }

  private async findTarget(id: string, actor: AuthUser, allowDeleted = false): Promise<TargetUser> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true, email: true, fullName: true, locale: true, isActive: true, deletedAt: true,
        updatedAt: true, branchId: true, partyType: true, partyId: true,
        roles: { select: { role: { select: { code: true, permissions: { select: { permission: { select: { code: true } } } } } } } },
      },
    }) as TargetUser | null;
    const scope = branchScope(actor);
    if (!user || (scope && user.branchId !== scope) || (!allowDeleted && user.deletedAt)) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  /**
   * Whoever can edit, reset the password of, sign out, deactivate or delete a user effectively controls that account.
   * So an actor may only manage users whose permissions are a subset of their own; otherwise `users:update`
   * would be a path to take over any more privileged account (privilege escalation by account takeover).
   */
  private assertCanManageTarget(target: TargetUser, actor: AuthUser): void {
    if (isSystemAdmin(actor)) return;
    if (target.roles.some((r) => r.role.code === 'SYSTEM_ADMIN')) {
      throw new ForbiddenException('Only a system administrator can change another administrator');
    }
    const targetPermissions = target.roles.flatMap((r) => (r.role.permissions ?? []).map((p) => p.permission.code));
    if (missingPermissions(actor, targetPermissions).length > 0) {
      throw new ForbiddenException('Cannot manage a user who holds permissions you do not hold');
    }
  }

  /** Removing the last active administrator would lock everybody out of user management. */
  private async assertNotLastAdmin(target: TargetUser, remainsAdmin: boolean): Promise<void> {
    const wasAdmin = target.roles.some((r) => r.role.code === 'SYSTEM_ADMIN');
    if (!wasAdmin || remainsAdmin) return;
    const others = await this.prisma.user.count({
      where: {
        id: { not: target.id },
        isActive: true,
        deletedAt: null,
        roles: { some: { role: { code: 'SYSTEM_ADMIN' } } },
      },
    });
    if (others === 0) throw new ForbiddenException('At least one active system administrator must remain');
  }

  private async loadAssignableRoles(roleCodes: string[]): Promise<(RoleWithPermissions & { id: string })[]> {
    const codes = [...new Set(roleCodes)];
    if (codes.length === 0) throw new BadRequestException('At least one role is required');
    const roles = await this.withoutTenant(() => this.prisma.role.findMany({
      where: { code: { in: codes } },
      include: { permissions: { include: { permission: true } } },
    }));
    if (roles.length !== codes.length) throw new NotFoundException('One or more roles do not exist');
    return roles.map((r) => ({ id: r.id, code: r.code, permissions: r.permissions.map((p) => p.permission.code) }));
  }

  async list(page: number, pageSize: number, actor: AuthUser, includeDeleted = false) {
    const scope = branchScope(actor);
    const where = {
      ...(scope ? { branchId: scope } : {}),
      ...(includeDeleted && isSystemAdmin(actor) ? {} : { deletedAt: null }),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: PUBLIC_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.user.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  async get(id: string, actor: AuthUser) {
    await this.findTarget(id, actor);
    return this.prisma.user.findUnique({ where: { id }, select: PUBLIC_SELECT });
  }

  async create(dto: CreateUserDto, actor: AuthUser) {
    if (dto.branchId && branchScope(actor) && dto.branchId !== branchScope(actor)) {
      throw new ForbiddenException('Cannot create a user in another branch');
    }
    const branchId = branchScope(actor) ?? dto.branchId ?? null;
    if (branchId && !(await this.prisma.branch.findUnique({ where: { id: branchId } }))) {
      throw new NotFoundException('Branch not found');
    }
    const email = dto.email.toLowerCase();
    if (await this.withoutTenant(() => this.prisma.user.findUnique({ where: { email } }))) {
      throw new ConflictException('Email already in use');
    }
    const roles = await this.loadAssignableRoles(dto.roleCodes);
    // No privilege escalation: only a system administrator can hand out SYSTEM_ADMIN, and
    // nobody can grant permissions they do not hold themselves.
    assertCanAssignRoles(actor, roles);
    const user = await this.prisma.user.create({
      data: {
        email,
        fullName: dto.fullName,
        // Without a supplied password the account starts with an unguessable hash and
        // can only be entered through the one-time invite link returned below.
        passwordHash: await bcrypt.hash(dto.password ?? randomBytes(32).toString('base64url'), 12),
        branchId,
        partyType: dto.partyType ?? null,
        partyId: dto.partyId ?? null,
        roles: { create: roles.map((r) => ({ roleId: r.id })) },
      },
      select: PUBLIC_SELECT,
    });
    await this.audit.record({
      userId: actor.id,
      action: 'CREATE',
      entity: 'User',
      entityId: user.id,
      newData: { email, roles: dto.roleCodes, branchId },
    });
    if (dto.password !== undefined) return user;

    const invite = await this.auth.createPasswordResetLink(user.id, actor.id, 'invite');
    return { ...user, inviteToken: invite.token, inviteExpiresAt: invite.expiresAt };
  }

  async update(id: string, dto: UpdateUserDto, actor: AuthUser) {
    const target = await this.findTarget(id, actor);
    this.assertCanManageTarget(target, actor);
    if (dto.expectedUpdatedAt && new Date(dto.expectedUpdatedAt).getTime() !== target.updatedAt.getTime()) {
      throw new ConflictException('The user was changed by someone else. Reload and try again.');
    }

    const data: {
      email?: string; fullName?: string; locale?: string; branchId?: string | null;
      partyType?: string | null; partyId?: string | null;
    } = {};
    if (dto.email !== undefined) {
      const email = dto.email.toLowerCase();
      const existing = await this.withoutTenant(() => this.prisma.user.findUnique({ where: { email } }));
      if (existing && existing.id !== id) throw new ConflictException('Email already in use');
      data.email = email;
    }
    if (dto.fullName !== undefined) data.fullName = dto.fullName;
    if (dto.locale !== undefined) data.locale = dto.locale;
    if (dto.branchId !== undefined) {
      if (dto.branchId === null && branchScope(actor)) {
        throw new ForbiddenException('Only an all-branches administrator can remove a user from their branch');
      }
      if (dto.branchId !== null && branchScope(actor) && dto.branchId !== branchScope(actor)) {
        throw new ForbiddenException('Cannot move a user to another branch');
      }
      if (dto.branchId && !(await this.prisma.branch.findUnique({ where: { id: dto.branchId } }))) {
        throw new NotFoundException('Branch not found');
      }
      data.branchId = dto.branchId;
    }
    if (dto.partyType !== undefined) {
      data.partyType = dto.partyType;
      data.partyId = dto.partyType ? (dto.partyId ?? null) : null;
    } else if (dto.partyId !== undefined) {
      data.partyId = dto.partyId;
    }

    const user = await this.prisma.user.update({ where: { id }, data, select: PUBLIC_SELECT });
    // Changing the login identity invalidates every existing session.
    if (data.email && data.email !== target.email) {
      await this.prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    await this.audit.record({
      userId: actor.id,
      action: 'UPDATE',
      entity: 'User',
      entityId: id,
      oldData: { email: target.email, fullName: target.fullName, locale: target.locale, branchId: target.branchId, partyType: target.partyType, partyId: target.partyId },
      newData: {
        email: data.email ?? target.email,
        fullName: data.fullName ?? target.fullName,
        locale: data.locale ?? target.locale,
        branchId: dto.branchId !== undefined ? data.branchId : target.branchId,
        partyType: data.partyType ?? target.partyType,
        partyId: 'partyId' in data ? data.partyId : target.partyId,
      },
    });
    return user;
  }

  async updateRoles(id: string, dto: UpdateUserRolesDto, actor: AuthUser) {
    const target = await this.findTarget(id, actor);
    this.assertCanManageTarget(target, actor);
    if (id === actor.id) throw new ForbiddenException('You cannot change your own roles');
    const roles = await this.loadAssignableRoles(dto.roleCodes);
    assertCanAssignRoles(actor, roles);
    const codes = roles.map((r) => r.code);
    await this.assertNotLastAdmin(target, codes.includes('SYSTEM_ADMIN'));

    await this.prisma.$transaction([
      this.prisma.userRole.deleteMany({ where: { userId: id } }),
      this.prisma.userRole.createMany({ data: roles.map((r) => ({ userId: id, roleId: r.id })) }),
      // Access tokens carry the old permissions, so every session must be renewed.
      this.prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    await this.audit.record({
      userId: actor.id,
      action: 'UPDATE_ROLES',
      entity: 'User',
      entityId: id,
      oldData: { roleCodes: target.roles.map((r) => r.role.code) },
      newData: { roleCodes: codes },
      reason: dto.reason,
    });
    return this.prisma.user.findUnique({ where: { id }, select: PUBLIC_SELECT });
  }

  async createResetLink(id: string, reason: string, actor: AuthUser) {
    const target = await this.findTarget(id, actor);
    this.assertCanManageTarget(target, actor);
    return this.auth.createPasswordResetLink(id, actor.id, reason);
  }

  async sessions(id: string, actor: AuthUser) {
    const target = await this.findTarget(id, actor);
    this.assertCanManageTarget(target, actor);
    const items = await this.prisma.refreshToken.findMany({
      where: { userId: id, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, ip: true, userAgent: true, createdAt: true, expiresAt: true },
      orderBy: { createdAt: 'desc' },
    });
    return { items, total: items.length };
  }

  async revokeSessions(id: string, reason: string, actor: AuthUser) {
    const target = await this.findTarget(id, actor);
    this.assertCanManageTarget(target, actor);
    const result = await this.prisma.refreshToken.updateMany({
      where: { userId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.audit.record({
      userId: actor.id,
      action: 'REVOKE_SESSIONS',
      entity: 'User',
      entityId: id,
      newData: { revoked: result.count },
      reason,
    });
    return { revoked: result.count };
  }

  async softDelete(id: string, reason: string, actor: AuthUser) {
    if (id === actor.id) throw new ForbiddenException('You cannot delete your own account');
    const target = await this.findTarget(id, actor);
    this.assertCanManageTarget(target, actor);
    await this.assertNotLastAdmin(target, false);

    const user = await this.prisma.user.update({
      where: { id },
      data: { isActive: false, deletedAt: new Date() },
      select: PUBLIC_SELECT,
    });
    await this.prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    await this.prisma.passwordResetToken.updateMany({ where: { userId: id, usedAt: null }, data: { usedAt: new Date() } });
    await this.audit.record({
      userId: actor.id,
      action: 'DELETE',
      entity: 'User',
      entityId: id,
      oldData: { isActive: target.isActive, deletedAt: null },
      newData: { isActive: false, deletedAt: user.deletedAt?.toISOString() ?? null },
      reason,
    });
    return user;
  }

  async restore(id: string, reason: string, actor: AuthUser) {
    const target = await this.findTarget(id, actor, true);
    if (!target.deletedAt) throw new BadRequestException('User is not deleted');
    this.assertCanManageTarget(target, actor);
    const user = await this.prisma.user.update({
      where: { id },
      data: { deletedAt: null, isActive: true },
      select: PUBLIC_SELECT,
    });
    await this.audit.record({
      userId: actor.id,
      action: 'RESTORE',
      entity: 'User',
      entityId: id,
      oldData: { deletedAt: target.deletedAt.toISOString(), isActive: target.isActive },
      newData: { deletedAt: null, isActive: true },
      reason,
    });
    return user;
  }

  async setActive(id: string, isActive: boolean, reason: string, actor: AuthUser) {
    if (id === actor.id && !isActive) throw new ForbiddenException('You cannot deactivate your own account');
    const target = await this.findTarget(id, actor);
    this.assertCanManageTarget(target, actor);
    if (!isActive) await this.assertNotLastAdmin(target, false);
    const user = await this.prisma.user.update({ where: { id }, data: { isActive }, select: PUBLIC_SELECT });
    if (!isActive) {
      await this.prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    await this.audit.record({
      userId: actor.id,
      action: isActive ? 'ACTIVATE' : 'DEACTIVATE',
      entity: 'User',
      entityId: id,
      oldData: { isActive: target.isActive },
      newData: { isActive },
      reason,
    });
    return user;
  }
}
