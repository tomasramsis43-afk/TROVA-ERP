import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { AuthService, hashToken } from './auth.service';

process.env.JWT_ACCESS_SECRET = 'test-access-secret';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret';

function build(
  user: Record<string, unknown> | null,
  storedToken?: Record<string, unknown>,
  initialAttempts?: Record<string, Record<string, unknown>>,
) {
  const prisma = {
    user: {
      findUnique: jest.fn().mockResolvedValue(user),
      update: jest.fn().mockResolvedValue({}),
    },
    refreshToken: {
      create: jest.fn().mockResolvedValue({}),
      findUnique: jest.fn().mockResolvedValue(storedToken ?? null),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({}),
    },
    loginAttempt: (() => {
      const attempts = new Map<string, Record<string, unknown>>(Object.entries(initialAttempts ?? {}));
      return {
        findUnique: jest.fn(async ({ where }: { where: { email: string } }) => attempts.get(where.email) ?? null),
        upsert: jest.fn(async ({ where, update, create }: { where: { email: string }; update: Record<string, unknown>; create: object }) => {
          const existing = attempts.get(where.email);
          const record: Record<string, unknown> = existing ? { ...existing } : { ...create };
          if (existing) {
            for (const [field, value] of Object.entries(update)) {
              const inc = value && typeof value === 'object' && 'increment' in value ? (value as { increment: number }).increment : null;
              record[field] = inc === null ? value : (existing[field] as number) + inc;
            }
          }
          attempts.set(where.email, record);
          return record;
        }),
        update: jest.fn(async ({ where, data }: { where: { email: string }; data: Record<string, unknown> }) => {
          const record = { ...attempts.get(where.email), ...data };
          attempts.set(where.email, record);
          return record;
        }),
        deleteMany: jest.fn(async ({ where }: { where: { email: string } }) => {
          attempts.delete(where.email);
          return { count: 1 };
        }),
      };
    })(),
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const service = new AuthService(prisma as never, new JwtService({}), audit as never);
  return { service, prisma, audit };
}

function buildReset(user: Record<string, unknown> | null) {
  const prisma = {
    user: { findUnique: jest.fn().mockResolvedValue(user), update: jest.fn().mockResolvedValue({}) },
    passwordResetToken: {
      create: jest.fn().mockResolvedValue({}),
      findUnique: jest.fn().mockResolvedValue(null),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      update: jest.fn().mockResolvedValue({}),
    },
    refreshToken: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    $transaction: jest.fn(async (ops: unknown[]) => Promise.all(ops as Promise<unknown>[])),
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  return { service: new AuthService(prisma as never, new JwtService({}), audit as never), prisma, audit };
}

describe('AuthService', () => {
  it('rejects wrong password and audits the failure', async () => {
    const hash = await bcrypt.hash('correct-password', 4);
    const { service, audit } = build({ id: 'u1', email: 'a@b.c', passwordHash: hash, isActive: true });
    await expect(service.login('a@b.c', 'wrong-password', {})).rejects.toThrow(UnauthorizedException);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'LOGIN_FAILED' }));
  });

  it('persists failed attempts and locks after five', async () => {
    const hash = await bcrypt.hash('correct-password', 4);
    const { service, prisma } = build({ id: 'u1', email: 'a@b.c', passwordHash: hash, isActive: true });
    for (let i = 0; i < 5; i++) {
      await expect(service.login('a@b.c', 'wrong-password', {})).rejects.toThrow(UnauthorizedException);
    }
    expect(prisma.loginAttempt.upsert).toHaveBeenCalledTimes(5);
    // The fifth failure sets the lock; earlier ones only increment.
    expect(prisma.loginAttempt.update).toHaveBeenCalledTimes(1);
    expect(prisma.loginAttempt.update.mock.calls[0][0].data.lockedUntil).toBeInstanceOf(Date);
    await expect(service.login('a@b.c', 'correct-password', {})).rejects.toThrow('Account locked');
  });

  it('counts concurrent wrong guesses atomically and still locks the account', async () => {
    const hash = await bcrypt.hash('correct-password', 4);
    const { service, prisma } = build({ id: 'u1', email: 'a@b.c', passwordHash: hash, isActive: true });
    // Five guesses in flight at once all see "no prior attempts"; a read-then-write counter would stay at 1.
    await Promise.all(
      Array.from({ length: 5 }, () => expect(service.login('a@b.c', 'wrong-password', {})).rejects.toThrow(UnauthorizedException)),
    );
    expect(prisma.loginAttempt.update).toHaveBeenCalledTimes(1);
    await expect(service.login('a@b.c', 'correct-password', {})).rejects.toThrow('Account locked');
  });

  it('restarts the counter after the lockout window expires', async () => {
    const hash = await bcrypt.hash('correct-password', 4);
    const { service, prisma } = build(
      { id: 'u1', email: 'a@b.c', passwordHash: hash, isActive: true },
      undefined,
      { 'a@b.c': { email: 'a@b.c', failedCount: 5, lockedUntil: new Date(Date.now() - 1000) } },
    );
    await expect(service.login('a@b.c', 'wrong-password', {})).rejects.toThrow(UnauthorizedException);
    const first = prisma.loginAttempt.upsert.mock.calls[0][0] as unknown as {
      update: { failedCount: number; lockedUntil: Date | null };
    };
    expect(first.update.failedCount).toBe(1);
    expect(first.update.lockedUntil).toBeNull();
  });

  it('rejects inactive users', async () => {
    const hash = await bcrypt.hash('correct-password', 4);
    const { service } = build({ id: 'u1', email: 'a@b.c', passwordHash: hash, isActive: false });
    await expect(service.login('a@b.c', 'correct-password', {})).rejects.toThrow(UnauthorizedException);
  });

  it('issues tokens and stores only the refresh token hash', async () => {
    const hash = await bcrypt.hash('correct-password', 4);
    const { service, prisma } = build({ id: 'u1', email: 'a@b.c', passwordHash: hash, isActive: true });
    const tokens = await service.login('a@b.c', 'correct-password', {});
    const stored = prisma.refreshToken.create.mock.calls[0][0].data;
    expect(stored.tokenHash).toBe(hashToken(tokens.refreshToken));
    expect(stored.tokenHash).not.toBe(tokens.refreshToken);
  });

  it('rejects a revoked refresh token', async () => {
    const { service } = build(null, { id: 't', userId: 'u1', revokedAt: new Date(), expiresAt: new Date(Date.now() + 1e6) });
    await expect(service.refresh('x'.repeat(30), {})).rejects.toThrow(UnauthorizedException);
  });

  it('does not revoke every session when a token was revoked a moment ago (parallel refresh race)', async () => {
    const { service, prisma } = build(null, { id: 't', userId: 'u1', revokedAt: new Date(Date.now() - 2000), expiresAt: new Date(Date.now() + 1e6) });
    await expect(service.refresh('x'.repeat(30), {})).rejects.toThrow(UnauthorizedException);
    expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
  });

  it('revokes all sessions when a long-revoked refresh token is replayed', async () => {
    const { service, prisma } = build(null, { id: 't', userId: 'u1', revokedAt: new Date(Date.now() - 60_000), expiresAt: new Date(Date.now() + 1e6) });
    await expect(service.refresh('x'.repeat(30), {})).rejects.toThrow(UnauthorizedException);
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({ where: { userId: 'u1', revokedAt: null }, data: { revokedAt: expect.any(Date) } });
  });

  describe('password reset', () => {
    const original = process.env.PASSWORD_RESET_EXPOSE_TOKEN;

    afterEach(() => {
      if (original === undefined) delete process.env.PASSWORD_RESET_EXPOSE_TOKEN;
      else process.env.PASSWORD_RESET_EXPOSE_TOKEN = original;
    });

    it('never returns the reset token in production responses', async () => {
      delete process.env.PASSWORD_RESET_EXPOSE_TOKEN;
      const { service } = buildReset({ id: 'u1', email: 'a@b.c', isActive: true });
      const result = await service.forgotPassword('a@b.c');
      expect(result).toEqual({ ok: true });
      expect(JSON.stringify(result)).not.toMatch(/token/i);
    });

    it('stores only the hash of the reset token', async () => {
      process.env.PASSWORD_RESET_EXPOSE_TOKEN = 'true';
      const { service, prisma } = buildReset({ id: 'u1', email: 'a@b.c', isActive: true });
      const result = await service.forgotPassword('a@b.c');
      const raw = result.token!;
      expect(raw).toBeTruthy();
      const stored = prisma.passwordResetToken.create.mock.calls[0][0].data;
      expect(stored.tokenHash).toBe(hashToken(raw));
      expect(stored.tokenHash).not.toBe(raw);
      // Older links are invalidated.
      expect(prisma.passwordResetToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'u1', usedAt: null },
        data: { usedAt: expect.any(Date) },
      });
    });

    it('answers identically for unknown accounts (no enumeration)', async () => {
      process.env.PASSWORD_RESET_EXPOSE_TOKEN = 'true';
      const { service, prisma } = buildReset(null);
      await expect(service.forgotPassword('nobody@example.com')).resolves.toEqual({ ok: true });
      expect(prisma.passwordResetToken.create).not.toHaveBeenCalled();
    });

    it('looks the reset token up by hash, not by its raw value', async () => {
      const { service, prisma } = buildReset({ id: 'u1', email: 'a@b.c', isActive: true });
      await expect(service.resetPassword('raw-token-value-that-is-long', 'new-password-123')).rejects.toThrow();
      expect(prisma.passwordResetToken.findUnique).toHaveBeenCalledWith({
        where: { tokenHash: hashToken('raw-token-value-that-is-long') },
      });
    });
  });

  describe('admin-created reset links', () => {
    it('returns the raw token once and stores only its hash', async () => {
      const { service, prisma, audit } = buildReset({ id: 'u1', email: 'a@b.c', isActive: true, deletedAt: null });
      const result = await service.createPasswordResetLink('u1', 'admin1', 'new laptop');
      expect(result.token).toBeTruthy();
      expect(result.expiresAt.getTime()).toBeGreaterThan(Date.now());
      expect(prisma.passwordResetToken.create.mock.calls[0][0].data).toEqual({
        userId: 'u1',
        tokenHash: hashToken(result.token),
        expiresAt: result.expiresAt,
      });
      expect(prisma.passwordResetToken.create.mock.calls[0][0].data.tokenHash).not.toBe(result.token);
      expect(prisma.passwordResetToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'u1', usedAt: null },
        data: { usedAt: expect.any(Date) },
      });
      expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({
        userId: 'admin1', action: 'PASSWORD_RESET_LINK_CREATED', entityId: 'u1', reason: 'new laptop',
      }));
    });

    it('refuses to create a link for an inactive or deleted account', async () => {
      const inactive = buildReset({ id: 'u1', isActive: false, deletedAt: null });
      await expect(inactive.service.createPasswordResetLink('u1', 'admin1', 'test')).rejects.toThrow();
      const deleted = buildReset({ id: 'u1', isActive: true, deletedAt: new Date() });
      await expect(deleted.service.createPasswordResetLink('u1', 'admin1', 'test')).rejects.toThrow();
      expect(deleted.prisma.passwordResetToken.create).not.toHaveBeenCalled();
    });
  });
});

describe('AuthService.resetPassword single use', () => {
  function buildClaim(claimCount: number) {
    const tx = {
      passwordResetToken: { updateMany: jest.fn().mockResolvedValue({ count: claimCount }) },
      user: { update: jest.fn().mockResolvedValue({}) },
      refreshToken: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    };
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue({ id: 'u1', isActive: true }) },
      passwordResetToken: {
        findUnique: jest.fn().mockResolvedValue({ id: 'r1', userId: 'u1', usedAt: null, expiresAt: new Date(Date.now() + 60_000) }),
      },
      $transaction: jest.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    return { service: new AuthService(prisma as never, new JwtService({}), audit as never), tx, audit };
  }

  it('changes the password and revokes sessions when it claims the token', async () => {
    const { service, tx } = buildClaim(1);
    await service.resetPassword('raw-token', 'Passw0rdOK');
    expect(tx.passwordResetToken.updateMany.mock.calls[0][0].where).toMatchObject({ id: 'r1', usedAt: null });
    expect(tx.user.update).toHaveBeenCalledTimes(1);
    expect(tx.refreshToken.updateMany).toHaveBeenCalledTimes(1);
  });

  it('does not change the password when another request already claimed the token', async () => {
    const { service, tx, audit } = buildClaim(0);
    await expect(service.resetPassword('raw-token', 'Passw0rdOK')).rejects.toThrow('Invalid or expired reset token');
    expect(tx.user.update).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });
});
