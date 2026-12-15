import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { AuthUser, branchScope } from '../../common/decorators/auth.decorators';
import { businessDayIso } from '../../common/utils/business-day';
import { PrismaService } from '../../database/prisma.service';
import { tenantStorage } from '../../database/tenant-context';
import { hourIn } from '../notifications/due-reminders.service';
import { PushService, pushOffline } from '../notifications/push.service';
import { AnomaliesService, Finding, Severity } from './anomalies.service';

const CHECK_EVERY_MS = Math.max(5, Number(process.env.ANOMALY_PUSH_EVERY_MINUTES) || 15) * 60 * 1000;
/** Business hours (Cairo by default) in which managers are notified; nothing is sent at night. */
const FROM_HOUR = Number(process.env.ANOMALY_PUSH_FROM_HOUR ?? 8);
const TO_HOUR = Number(process.env.ANOMALY_PUSH_TO_HOUR ?? 22);
const RANK: Record<Severity, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };

/** Lowest severity that is pushed (ANOMALY_PUSH_MIN_SEVERITY = HIGH | MEDIUM | LOW, default MEDIUM). */
export function minSeverity(): Severity {
  const v = String(process.env.ANOMALY_PUSH_MIN_SEVERITY ?? '').toUpperCase();
  return v === 'HIGH' || v === 'LOW' ? v : 'MEDIUM';
}

/** The Arabic notification for the new findings, or null when there is nothing to say. */
export function alertText(findings: Pick<Finding, 'severity' | 'titleAr' | 'representative'>[]): { title: string; body: string } | null {
  if (!findings.length) return null;
  const high = findings.filter((f) => f.severity === 'HIGH').length;
  const title = high ? `⚠️ ${findings.length} خطأ جديد (${high} عالي الخطورة)` : `تنبيه: ${findings.length} خطأ جديد`;
  const sorted = [...findings].sort((a, b) => RANK[a.severity] - RANK[b.severity]);
  const lines = sorted.slice(0, 3).map((f) => `• ${f.titleAr}${f.representative ? ` — ${f.representative}` : ''}`);
  if (findings.length > 3) lines.push(`و${findings.length - 3} غيرهم — افتح «مراجعة الأخطاء»`);
  return { title, body: lines.join('\n') };
}

/**
 * Pushes today's new mistakes (from the error review) to the phones of managers who may see that review
 * (permission reports:view) and signed in to the mobile app. Each finding is sent once per server run;
 * nothing new is stored, so a restart may repeat today's findings in a single summary.
 */
@Injectable()
export class AnomalyAlertsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AnomalyAlertsService.name);
  private timer?: ReturnType<typeof setInterval>;
  /** userId → finding ids already pushed, for the current business day. */
  private readonly seen = new Map<string, Set<string>>();
  private seenDay = '';

  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushService,
    private readonly anomalies: AnomaliesService,
  ) {}

  onModuleInit() {
    if (pushOffline() || process.env.ANOMALY_PUSH_DISABLED === 'true') return;
    this.timer = setInterval(() => void this.tick(new Date()), CHECK_EVERY_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(now: Date): Promise<number> {
    const hour = hourIn(now);
    if (hour < FROM_HOUR || hour >= TO_HOUR) return 0;
    try {
      return await this.run(now);
    } catch (err) {
      this.logger.warn(`Error alerts failed: ${(err as Error).message}`);
      return 0;
    }
  }

  /** Reviews today for every manager with a registered phone; returns how many managers were notified. */
  async run(now: Date): Promise<number> {
    const today = businessDayIso(now);
    if (today !== this.seenDay) {
      this.seen.clear();
      this.seenDay = today;
    }
    const managers = await tenantStorage.run({ organizationId: null, bypass: true, branchId: null }, () => this.managers());
    const floor = RANK[minSeverity()];
    let notified = 0;
    for (const user of managers) {
      const report = await tenantStorage.run(
        { organizationId: user.organizationId, bypass: false, branchId: branchScope(user) },
        () => this.anomalies.review(user, { from: today, to: today }),
      );
      const seen = this.seen.get(user.id) ?? new Set<string>();
      const fresh = report.findings.filter((f) => RANK[f.severity] <= floor && !seen.has(f.id));
      fresh.forEach((f) => seen.add(f.id));
      this.seen.set(user.id, seen);
      const text = alertText(fresh);
      if (!text) continue;
      if (await this.push.notifyUsers([user.id], { ...text, data: { target: 'alerts' } })) notified++;
    }
    return notified;
  }

  /** Active users holding reports:view who have at least one phone registered for notifications. */
  private async managers(): Promise<AuthUser[]> {
    const users = await this.prisma.user.findMany({
      where: {
        isActive: true,
        deletedAt: null,
        organizationId: { not: null },
        pushDevices: { some: {} },
        roles: { some: { role: { permissions: { some: { permission: { code: 'reports:view' } } } } } },
      },
      include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } },
    });
    return users.map((u) => ({
      id: u.id,
      email: u.email,
      roles: u.roles.map((r) => r.role.code),
      permissions: [...new Set(u.roles.flatMap((r) => r.role.permissions.map((p) => p.permission.code)))],
      branchId: u.branchId ?? null,
      organizationId: u.organizationId ?? null,
    }));
  }
}
