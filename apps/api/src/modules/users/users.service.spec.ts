import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { AuthUser } from '../../common/decorators/auth.decorators';
import { UsersService } from './users.service';

const TARGET = {
  id: 'u2',
  email: 'user@example.com',
  fullName: 'User',
  locale: 'ar',
  isActive: true,
  deletedAt: null,
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  branchId: null,
  partyType: null,
  partyId: null,
  roles: [{ role: { code: 'REPRESENTATIVE' } }],
};

const admin: AuthUser = {
  id: 'admin',
  email: 'admin@example.com',
  roles: ['SYSTEM_ADMIN'],
  permissions: ['users:view', 'users:create', 'users:update', 'users:delete'],
  branchId: null,
  organizationId: null,
};

const manager: AuthUser = { ...admin, id: 'manager', roles: ['GENERAL_MANAGER'] };

function build(target: Record<string, unknown> = TARGET) {
  const prisma = {
    user: {
      findUnique: jest.fn().mockResolvedValue(target),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(2),
      create: jest.fn().mockResolvedValue(target),
      update: jest.fn().mockImplementation(({ data }: { data: object }) => Promise.resolve({ ...target, ...data })),
    },
    branch: { findUnique: jest.fn().mockResolvedValue({ id: 'b1' }) },
    role: {
      findMany: jest.fn().mockResolvedValue([{ id: 'r1', code: 'REPRESENTATIVE', permissions: [] }]),
    },
    userRole: {
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    refreshToken: {
      findMany: jest.fn().mockResolvedValue([{ id: 's1', ip: '127.0.0.1', userAgent: 'test', createdAt: new Date(), expiresAt: new Date() }]),
      updateMany: jest.fn().mockResolvedValue({ count: 2 }),
    },
    passwordResetToken: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    $transaction: jest.fn(async (ops: unknown[]) => Promise.all(ops as Promise<unknown>[])),
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const auth = { createPasswordResetLink: jest.fn().mockResolvedValue({ token: 'one-time-token', expiresAt: new Date('2026-02-01T00:00:00.000Z') }) };
  return { service: new UsersService(prisma as never, audit as never, auth as never), prisma, audit, auth };
}

describe('UsersService', () => {
  describe('list', () => {
    it('hides soft-deleted users unless a system administrator asks for them', async () => {
      const { service, prisma } = build();
      await service.list(1, 25, admin);
      expect(prisma.user.findMany.mock.calls[0][0].where).toEqual({ deletedAt: null });
      await service.list(1, 25, admin, true);
      expect(prisma.user.findMany.mock.calls[1][0].where).toEqual({});
      await service.list(1, 25, manager, true);
      expect(prisma.user.findMany.mock.calls[2][0].where).toEqual({ deletedAt: null });
    });

    it('hides users outside a branch manager scope', async () => {
      const { service, prisma } = build();
      await service.list(1, 25, { ...manager, roles: ['ACCOUNTANT'], branchId: 'b1' });
      expect(prisma.user.findMany.mock.calls[0][0].where).toEqual({ branchId: 'b1', deletedAt: null });
    });
  });

  describe('create', () => {
    it('creates an invite without a password and stores only a hash', async () => {
      const { service, prisma, auth } = build();
      prisma.user.findUnique.mockResolvedValueOnce(null); // email availability check
      const result = await service.create({ email: 'new@example.com', fullName: 'New', roleCodes: ['REPRESENTATIVE'] }, admin);
      expect(prisma.user.create.mock.calls[0][0].data.passwordHash).toMatch(/^\$2/);
      expect(result).toEqual(expect.objectContaining({ inviteToken: 'one-time-token' }));
      expect(JSON.stringify(result)).not.toMatch(/passwordHash/i);
      expect(auth.createPasswordResetLink).toHaveBeenCalledWith(TARGET.id, admin.id, 'invite');
    });

    it('uses the supplied password when present (no invite)', async () => {
      const { service, prisma, auth } = build();
      prisma.user.findUnique.mockResolvedValueOnce(null); // email availability check
      const result = await service.create({ email: 'new@example.com', fullName: 'New', password: 'long-password-123', roleCodes: ['REPRESENTATIVE'] }, admin);
      expect(result).not.toHaveProperty('inviteToken');
      expect(auth.createPasswordResetLink).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('updates profile fields and audits old/new values', async () => {
      const { service, prisma, audit } = build();
      await service.update(TARGET.id, { fullName: 'New name', locale: 'en' }, admin);
      expect(prisma.user.update).toHaveBeenCalledWith(expect.objectContaining({ data: { fullName: 'New name', locale: 'en' } }));
      expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'UPDATE', entityId: TARGET.id }));
    });

    it('rejects a stale edit and a duplicate email', async () => {
      const { service, prisma } = build();
      await expect(service.update(TARGET.id, { fullName: 'x', expectedUpdatedAt: '2020-01-01T00:00:00.000Z' }, admin)).rejects.toBeInstanceOf(ConflictException);

      prisma.user.findUnique.mockResolvedValueOnce(TARGET).mockResolvedValueOnce({ id: 'someone-else' });
      await expect(service.update(TARGET.id, { email: 'taken@example.com' }, admin)).rejects.toBeInstanceOf(ConflictException);
    });

    it('revokes sessions when the login email changes', async () => {
      const { service, prisma } = build();
      await service.update(TARGET.id, { email: 'NEW@example.com' }, admin);
      expect(prisma.user.update).toHaveBeenCalledWith(expect.objectContaining({ data: { email: 'new@example.com' } }));
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: TARGET.id, revokedAt: null } }));
    });

    it('does not let a non-administrator edit an administrator', async () => {
      const target = { ...TARGET, roles: [{ role: { code: 'SYSTEM_ADMIN' } }] };
      const { service } = build(target);
      await expect(service.update(TARGET.id, { fullName: 'x' }, manager)).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('roles', () => {
    it('replaces roles, signs the user out and records the reason', async () => {
      const { service, prisma, audit } = build();
      await service.updateRoles(TARGET.id, { roleCodes: ['REPRESENTATIVE'], reason: 'team change' }, admin);
      expect(prisma.userRole.deleteMany).toHaveBeenCalledWith({ where: { userId: TARGET.id } });
      expect(prisma.userRole.createMany).toHaveBeenCalledWith({ data: [{ userId: TARGET.id, roleId: 'r1' }] });
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: TARGET.id, revokedAt: null } }));
      expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'UPDATE_ROLES', reason: 'team change' }));
    });

    it('refuses self role changes and role escalation', async () => {
      const { service } = build();
      await expect(service.updateRoles(admin.id, { roleCodes: ['REPRESENTATIVE'], reason: 'self test' }, admin)).rejects.toBeInstanceOf(ForbiddenException);

      const built = build();
      built.prisma.role.findMany.mockResolvedValueOnce([{ id: 'r0', code: 'SYSTEM_ADMIN', permissions: [] }]);
      await expect(built.service.updateRoles(TARGET.id, { roleCodes: ['SYSTEM_ADMIN'], reason: 'escalate' }, manager)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('refuses to remove the last active administrator', async () => {
      const target = { ...TARGET, roles: [{ role: { code: 'SYSTEM_ADMIN' } }] };
      const { service, prisma } = build(target);
      prisma.user.count.mockResolvedValueOnce(0);
      await expect(service.updateRoles(TARGET.id, { roleCodes: ['REPRESENTATIVE'], reason: 'handover' }, admin)).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('password reset link', () => {
    it('delegates to auth and never returns a stored password', async () => {
      const { service, auth } = build();
      const result = await service.createResetLink(TARGET.id, 'forgot device', admin);
      expect(auth.createPasswordResetLink).toHaveBeenCalledWith(TARGET.id, admin.id, 'forgot device');
      expect(result.token).toBe('one-time-token');
      expect(JSON.stringify(result)).not.toMatch(/passwordHash/i);
    });
  });

  describe('managing more privileged users', () => {
    const privilegedTarget = {
      ...TARGET,
      roles: [{ role: { code: 'GENERAL_MANAGER', permissions: [{ permission: { code: 'treasury:post' } }] } }],
    };
    const limitedActor: AuthUser = {
      ...admin,
      id: 'limited',
      roles: ['CUSTOM_USER_ADMIN'],
      permissions: ['users:view', 'users:update'],
    };

    it('blocks a non-admin from resetting the password of a user with permissions they lack', async () => {
      const { service, auth } = build(privilegedTarget);
      await expect(service.createResetLink(TARGET.id, 'takeover', limitedActor)).rejects.toThrow(ForbiddenException);
      expect(auth.createPasswordResetLink).not.toHaveBeenCalled();
    });

    it('blocks a non-admin from deactivating or deleting such a user', async () => {
      const { service } = build(privilegedTarget);
      await expect(service.setActive(TARGET.id, false, 'x', limitedActor)).rejects.toThrow(ForbiddenException);
      await expect(service.softDelete(TARGET.id, 'x', limitedActor)).rejects.toThrow(ForbiddenException);
    });

    it('allows managing a user whose permissions are a subset of the actor\'s', async () => {
      const { service, auth } = build(privilegedTarget);
      const actor: AuthUser = { ...limitedActor, permissions: [...limitedActor.permissions, 'treasury:post'] };
      await service.createResetLink(TARGET.id, 'ok', actor);
      expect(auth.createPasswordResetLink).toHaveBeenCalled();
    });

    it('lets a system administrator manage anyone', async () => {
      const { service, auth } = build(privilegedTarget);
      await service.createResetLink(TARGET.id, 'ok', admin);
      expect(auth.createPasswordResetLink).toHaveBeenCalled();
    });
  });

  describe('sessions', () => {
    it('lists active sessions without token hashes and revokes them on request', async () => {
      const { service, prisma, audit } = build();
      const result = await service.sessions(TARGET.id, admin);
      expect(result.total).toBe(1);
      expect(JSON.stringify(result)).not.toMatch(/tokenHash/i);
      await expect(service.revokeSessions(TARGET.id, 'lost device', admin)).resolves.toEqual({ revoked: 2 });
      expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'REVOKE_SESSIONS', reason: 'lost device' }));
      expect(prisma.refreshToken.updateMany).toHaveBeenCalled();
    });
  });

  describe('soft delete and restore', () => {
    it('deactivates, revokes sessions, invalidates reset links and audits the reason', async () => {
      const { service, prisma, audit } = build();
      const result = await service.softDelete(TARGET.id, 'left company', admin);
      expect(prisma.user.update).toHaveBeenCalledWith(expect.objectContaining({
        data: { isActive: false, deletedAt: expect.any(Date) },
      }));
      expect(prisma.passwordResetToken.updateMany).toHaveBeenCalled();
      expect(result.deletedAt).toBeInstanceOf(Date);
      expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'DELETE', reason: 'left company' }));
    });

    it('cannot delete yourself or the last administrator', async () => {
      const { service } = build();
      await expect(service.softDelete(admin.id, 'self', admin)).rejects.toBeInstanceOf(ForbiddenException);

      const target = { ...TARGET, roles: [{ role: { code: 'SYSTEM_ADMIN' } }] };
      const built = build(target);
      built.prisma.user.count.mockResolvedValueOnce(0);
      await expect(built.service.softDelete(TARGET.id, 'last admin', admin)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('restores a deleted account as active and refuses a live one', async () => {
      const { service, prisma, audit } = build({ ...TARGET, deletedAt: new Date('2026-01-02T00:00:00.000Z'), isActive: false });
      await service.restore(TARGET.id, 'came back', admin);
      expect(prisma.user.update).toHaveBeenCalledWith(expect.objectContaining({ data: { deletedAt: null, isActive: true } }));
      expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'RESTORE', reason: 'came back' }));

      const live = build();
      await expect(live.service.restore(TARGET.id, 'not deleted', admin)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('hides a deleted user from every mutation route', async () => {
      const { service } = build({ ...TARGET, deletedAt: new Date('2026-01-02T00:00:00.000Z') });
      await expect(service.update(TARGET.id, { fullName: 'x' }, admin)).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.updateRoles(TARGET.id, { roleCodes: ['REPRESENTATIVE'], reason: 'x' }, admin)).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.sessions(TARGET.id, admin)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('status', () => {
    it('still blocks self-deactivation and keeps the last administrator active', async () => {
      const { service } = build();
      await expect(service.setActive(admin.id, false, 'self', admin)).rejects.toBeInstanceOf(ForbiddenException);

      const target = { ...TARGET, roles: [{ role: { code: 'SYSTEM_ADMIN' } }] };
      const built = build(target);
      built.prisma.user.count.mockResolvedValueOnce(0);
      await expect(built.service.setActive(TARGET.id, false, 'last admin', admin)).rejects.toBeInstanceOf(ForbiddenException);
    });
  });
});
