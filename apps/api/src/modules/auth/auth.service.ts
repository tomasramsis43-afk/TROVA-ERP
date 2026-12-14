import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';
import { AuthUser } from '../../common/decorators/auth.decorators';
import { loadEnv } from '../../config/env';
import { PrismaService } from '../../database/prisma.service';
import { tenantStorage } from '../../database/tenant-context';
import { AuditService } from '../audit/audit.service';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: string;
}

export interface ClientInfo {
  ip?: string;
  userAgent?: string;
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * A real bcrypt hash of a throwaway value. Comparing against it when the account does
 * not exist keeps login timing (and therefore account existence) from leaking.
 */
const DUMMY_PASSWORD_HASH = '$2a$12$aPjnHNL9pFRGMcmKBhOc9.uJZzHYjjDZ5bvWfx3cjq.OY7KQGiDNq';

@Injectable()
export class AuthService {
  private readonly env = loadEnv();

  /** Failed-login state is persisted so restarts and multiple instances share it. */
  private static readonly MAX_ATTEMPTS = 5;
  private static readonly LOCKOUT_MS = 15 * 60 * 1000;
  /** A refresh token revoked this recently is a parallel request that lost the rotation race, not theft. */
  private static readonly REUSE_GRACE_MS = 10_000;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
  ) {}

  /** Authentication lookups must see users across organizations before a tenant context exists. */
  private withoutTenant<T>(work: () => Promise<T>): Promise<T> {
    return tenantStorage.run({ organizationId: null, bypass: true }, async () => work());
  }

  /** Loads the user with flattened roles and permissions; null if inactive/missing. */
  async loadAuthUser(userId: string): Promise<AuthUser | null> {
    const user = await this.withoutTenant(() => this.prisma.user.findUnique({
      where: { id: userId },
      include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } },
    }));
    if (!user || !user.isActive) return null;
    const roles = user.roles.map((ur) => ur.role.code);
    const permissions = [
      ...new Set(user.roles.flatMap((ur) => ur.role.permissions.map((rp) => rp.permission.code))),
    ];
    return { id: user.id, email: user.email, roles, permissions, branchId: user.branchId ?? null, organizationId: user.organizationId ?? null };
  }

  async login(email: string, password: string, client: ClientInfo): Promise<TokenPair> {
    const key = email.toLowerCase();
    const state = await this.withoutTenant(() => this.prisma.loginAttempt.findUnique({ where: { email: key } }));
    const lockUntil = state?.lockedUntil ?? null;
    if (lockUntil && lockUntil.getTime() > Date.now()) {
      const minutes = Math.ceil((lockUntil.getTime() - Date.now()) / 60_000);
      throw new UnauthorizedException(`Account locked. Try again in ${minutes} minute(s).`);
    }

    const user = await this.withoutTenant(() => this.prisma.user.findUnique({ where: { email: key } }));
    // Always run bcrypt (even for an unknown email) so the response time does not reveal which accounts exist.
    const passwordOk = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
    const ok = user?.isActive && passwordOk;
    if (!user || !ok) {
      // An expired lockout starts a fresh counter; a live one cannot be reached here. The increment is a single
      // atomic statement, so concurrent guesses cannot all read the same count and under-report.
      const attempt = await this.withoutTenant(() =>
        this.prisma.loginAttempt.upsert({
          where: { email: key },
          update: lockUntil ? { failedCount: 1, lockedUntil: null } : { failedCount: { increment: 1 } },
          create: { email: key, failedCount: 1, lockedUntil: null },
        }),
      );
      if (attempt.failedCount >= AuthService.MAX_ATTEMPTS && !attempt.lockedUntil) {
        await this.withoutTenant(() =>
          this.prisma.loginAttempt.update({
            where: { email: key },
            data: { lockedUntil: new Date(Date.now() + AuthService.LOCKOUT_MS) },
          }),
        );
      }
      await this.audit.record({ action: 'LOGIN_FAILED', entity: 'User', newData: { email }, ...client });
      throw new UnauthorizedException('Invalid credentials');
    }

    // Success: clear failed attempts.
    await this.withoutTenant(async () => {
      await this.prisma.loginAttempt.deleteMany({ where: { email: key } });
      await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    });
    await this.audit.record({ userId: user.id, action: 'LOGIN', entity: 'User', entityId: user.id, ...client });
    return this.issueTokens(user.id, user.email, client);
  }

  /** Rotating refresh tokens: the presented token is revoked and a new pair is issued. */
  async refresh(refreshToken: string, client: ClientInfo): Promise<TokenPair> {
    const stored = await this.withoutTenant(() => this.prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(refreshToken) } }));
    if (!stored) throw new UnauthorizedException('Invalid refresh token');
    // Reuse of a revoked token indicates theft: revoke the entire token family for that user.
    if (stored.revokedAt) {
      // Inside the grace window only this request is rejected; the sessions the winner just issued stay valid.
      if (Date.now() - stored.revokedAt.getTime() <= AuthService.REUSE_GRACE_MS) {
        throw new UnauthorizedException('Invalid refresh token');
      }
      await this.prisma.refreshToken.updateMany({ where: { userId: stored.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      throw new UnauthorizedException('Refresh token reuse detected; all sessions revoked');
    }
    if (stored.expiresAt < new Date()) throw new UnauthorizedException('Invalid refresh token');
    const user = await this.withoutTenant(() => this.prisma.user.findUnique({ where: { id: stored.userId } }));
    if (!user || !user.isActive) throw new UnauthorizedException('Invalid refresh token');

    // Claim the token atomically: of two concurrent refreshes with the same token only one may succeed.
    const claimed = await this.prisma.refreshToken.updateMany({ where: { id: stored.id, revokedAt: null }, data: { revokedAt: new Date() } });
    if (claimed.count !== 1) throw new UnauthorizedException('Invalid refresh token');
    return this.issueTokens(user.id, user.email, client);
  }

  async logout(refreshToken: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /**
   * Generates a password-reset token (valid 1 hour) and stores only its SHA-256 hash.
   *
   * The token is deliberately NOT returned by the API: returning it would let any anonymous
   * caller reset any account's password (including the system administrator). Delivery is the
   * caller's job (email/SMS). `PASSWORD_RESET_EXPOSE_TOKEN=true` is honoured only outside
   * production so local setups and automated tests can still complete the flow.
   */
  async forgotPassword(email: string): Promise<{ ok: true; token?: string; expiresAt?: Date }> {
    const user = await this.withoutTenant(() => this.prisma.user.findUnique({ where: { email: email.toLowerCase() } }));
    const expiresAt = new Date(Date.now() + 3600_000);
    if (!user || !user.isActive) {
      // Same shape and timing for unknown/disabled accounts: no account enumeration.
      return { ok: true };
    }
    const token = randomBytes(32).toString('base64url');
    // Only the newest link stays valid.
    await this.prisma.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
    await this.prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash: hashToken(token), expiresAt } });
    await this.audit.record({ userId: user.id, action: 'FORGOT_PASSWORD', entity: 'User', entityId: user.id });
    if (process.env.PASSWORD_RESET_EXPOSE_TOKEN === 'true' && this.env.nodeEnv !== 'production') {
      return { ok: true, token, expiresAt };
    }
    return { ok: true };
  }

  /**
   * Admin-initiated invite / password reset. Unlike the anonymous `forgotPassword` route,
   * the caller is authenticated and may receive the raw token once for out-of-band delivery
   * (email/SMS). Only its SHA-256 hash is stored, and older unused links are invalidated.
   */
  async createPasswordResetLink(userId: string, actorId: string, reason?: string): Promise<{ token: string; expiresAt: Date }> {
    const user = await this.withoutTenant(() => this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, isActive: true, deletedAt: true },
    }));
    if (!user || !user.isActive || user.deletedAt) throw new BadRequestException('User not found');

    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + 3600_000);
    await this.withoutTenant(async () => {
      await this.prisma.passwordResetToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date() } });
      await this.prisma.passwordResetToken.create({ data: { userId, tokenHash: hashToken(token), expiresAt } });
    });
    await this.audit.record({
      userId: actorId,
      action: 'PASSWORD_RESET_LINK_CREATED',
      entity: 'User',
      entityId: userId,
      newData: { expiresAt: expiresAt.toISOString() },
      reason,
    });
    return { token, expiresAt };
  }

  async resetPassword(token: string, newPassword: string): Promise<void> {
    const rec = await this.withoutTenant(() => this.prisma.passwordResetToken.findUnique({ where: { tokenHash: hashToken(token) } }));
    if (!rec || rec.usedAt || rec.expiresAt < new Date()) throw new BadRequestException('Invalid or expired reset token');
    const user = await this.withoutTenant(() => this.prisma.user.findUnique({ where: { id: rec.userId } }));
    if (!user || !user.isActive) throw new BadRequestException('User not found');
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      throw new BadRequestException('Password must be at least 8 characters and contain a letter and a digit');
    }
    const passwordHash = await bcrypt.hash(newPassword, 12);
    await this.withoutTenant(async () => this.prisma.$transaction(async (tx) => {
      // Claim the token atomically: of two concurrent resets with the same link only one may succeed.
      const claimed = await tx.passwordResetToken.updateMany({
        where: { id: rec.id, usedAt: null, expiresAt: { gt: new Date() } },
        data: { usedAt: new Date() },
      });
      if (claimed.count !== 1) throw new BadRequestException('Invalid or expired reset token');
      await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
      await tx.refreshToken.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
    }));
    await this.audit.record({ userId: user.id, action: 'RESET_PASSWORD', entity: 'User', entityId: user.id });
  }

  private async issueTokens(userId: string, email: string, client: ClientInfo): Promise<TokenPair> {
    const accessToken = await this.jwt.signAsync(
      { sub: userId, email },
      { secret: this.env.jwtAccessSecret, expiresIn: this.env.jwtAccessTtl as JwtSignOptions['expiresIn'] },
    );
    const refreshToken = randomBytes(48).toString('base64url');
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + this.env.jwtRefreshTtlDays * 86_400_000),
        userAgent: client.userAgent,
        ip: client.ip,
      },
    });
    return { accessToken, refreshToken, expiresIn: this.env.jwtAccessTtl };
  }
}
