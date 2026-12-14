import { BadRequestException, Injectable } from '@nestjs/common';
import { Decimal } from '@erp/accounting-engine';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../audit/audit.service';
import {
  DEFAULT_JOURNAL_THRESHOLD,
  DEFAULT_VOUCHER_THRESHOLD,
  JOURNAL_THRESHOLD_KEY,
  VOUCHER_THRESHOLD_KEY,
  isValidThreshold,
  readThreshold,
} from './approval-policy';

export interface ApprovalPolicy {
  voucherThreshold: string;
  journalThreshold: string;
}

/** Reads and changes the organization's approval thresholds. Stored as settings, but only this service may write them. */
@Injectable()
export class ApprovalPolicyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async load(): Promise<{ voucher: Decimal; journal: Decimal }> {
    const rows = await this.prisma.setting.findMany({ where: { key: { in: [VOUCHER_THRESHOLD_KEY, JOURNAL_THRESHOLD_KEY] } } });
    const map = new Map(rows.map((r) => [r.key, r.value]));
    return {
      voucher: readThreshold(map.get(VOUCHER_THRESHOLD_KEY), DEFAULT_VOUCHER_THRESHOLD),
      journal: readThreshold(map.get(JOURNAL_THRESHOLD_KEY), DEFAULT_JOURNAL_THRESHOLD),
    };
  }

  voucherThreshold(): Promise<Decimal> {
    return this.load().then((t) => t.voucher);
  }

  journalThreshold(): Promise<Decimal> {
    return this.load().then((t) => t.journal);
  }

  async get(): Promise<ApprovalPolicy> {
    const t = await this.load();
    return { voucherThreshold: t.voucher.toFixed(2), journalThreshold: t.journal.toFixed(2) };
  }

  async update(input: Partial<ApprovalPolicy>, actorId: string): Promise<ApprovalPolicy> {
    const organizationId = await this.prisma.tenantId();
    if (!organizationId) throw new BadRequestException('No organization context');
    const before = await this.get();
    const changes: Array<[string, string]> = [];
    if (input.voucherThreshold !== undefined) changes.push([VOUCHER_THRESHOLD_KEY, input.voucherThreshold]);
    if (input.journalThreshold !== undefined) changes.push([JOURNAL_THRESHOLD_KEY, input.journalThreshold]);
    for (const [, v] of changes) if (!isValidThreshold(v)) throw new BadRequestException('A threshold must be a non-negative amount with up to 2 decimals (0 turns the control off)');
    if (changes.length === 0) return before;
    await this.prisma.$transaction(
      changes.map(([key, value]) =>
        this.prisma.setting.upsert({
          where: { organizationId_key: { organizationId, key } },
          update: { value: value.trim() },
          create: { key, value: value.trim() },
        }),
      ),
    );
    const after = await this.get();
    await this.audit.record({ userId: actorId, action: 'UPDATE_APPROVAL_POLICY', entity: 'Setting', oldData: { ...before }, newData: { ...after } });
    return after;
  }
}
