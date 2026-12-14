import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { roundMoney } from '@erp/accounting-engine';
import { PageParams } from '../../common/utils/pagination';
import { AuthUser, branchScope } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreateVoucherDto } from './dto/treasury.dto';
import { VouchersService } from './vouchers.service';

/**
 * Maker-checker for payments and transfers above the approval threshold.
 * The request only stores what was asked for. Money moves when a DIFFERENT authorised user approves it, and then the
 * voucher is created through the normal VouchersService (balance, closed-day and funds checks are evaluated at approval time).
 */
@Injectable()
export class ApprovalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly vouchers: VouchersService,
    private readonly audit: AuditService,
  ) {}

  async submitVoucher(dto: CreateVoucherDto, actor: AuthUser | string) {
    const actorId = typeof actor === 'string' ? actor : actor.id;
    const branch = typeof actor === 'string' ? null : branchScope(actor);
    this.vouchers.validateShape(dto); // refuse malformed requests now, not at approval time
    const source = await this.prisma.financialAccount.findUnique({ where: { id: dto.financialAccountId }, select: { id: true, branchId: true } });
    if (!source || (branch && source.branchId !== branch)) throw new NotFoundException('Financial account not found');
    if (dto.toFinancialAccountId) {
      const destination = await this.prisma.financialAccount.findUnique({ where: { id: dto.toFinancialAccountId }, select: { id: true, branchId: true } });
      if (!destination || (branch && destination.branchId !== branch)) throw new NotFoundException('Financial account not found');
    }
    const existing = await this.prisma.approvalRequest.findUnique({ where: { idempotencyKey: dto.idempotencyKey } });
    if (existing) {
      if (branch && existing.branchId !== branch) throw new NotFoundException('Approval request not found');
      return existing;
    }
    const amount = roundMoney(dto.amount);
    try {
      const created = await this.prisma.approvalRequest.create({
        data: {
          kind: 'VOUCHER',
          amount: amount.toFixed(2),
          summary: `${dto.type} ${amount.toFixed(2)} — ${dto.description}`.slice(0, 300),
          payload: dto as unknown as Prisma.InputJsonValue,
          idempotencyKey: dto.idempotencyKey,
          requestedById: actorId,
          branchId: source.branchId,
        },
      });
      await this.audit.record({ userId: actorId, action: 'REQUEST_APPROVAL', entity: 'ApprovalRequest', entityId: created.id, newData: { number: created.number, kind: 'VOUCHER', amount: created.amount.toString() } });
      return created;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const again = await this.prisma.approvalRequest.findUnique({ where: { idempotencyKey: dto.idempotencyKey } });
        if (again) {
          if (branch && again.branchId !== branch) throw new NotFoundException('Approval request not found');
          return again;
        }
      }
      throw e;
    }
  }

  async list(p: PageParams, f: { status?: string }, user: AuthUser) {
    const branch = branchScope(user);
    const where: Prisma.ApprovalRequestWhereInput = {
      ...(branch ? { branchId: branch } : {}),
      ...(f.status === 'PENDING' || f.status === 'APPROVED' || f.status === 'REJECTED' ? { status: f.status } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.approvalRequest.findMany({ where, orderBy: { number: 'desc' }, skip: p.skip, take: p.pageSize }),
      this.prisma.approvalRequest.count({ where }),
    ]);
    return { items, total, page: p.page, pageSize: p.pageSize };
  }

  async get(id: string, actor?: AuthUser | string) {
    const r = await this.prisma.approvalRequest.findUnique({ where: { id } });
    const branch = !actor || typeof actor === 'string' ? null : branchScope(actor);
    if (!r || (branch && r.branchId !== branch)) throw new NotFoundException('Approval request not found');
    return r;
  }

  async approve(id: string, actor: AuthUser | string) {
    const actorId = typeof actor === 'string' ? actor : actor.id;
    const req = await this.get(id, actor);
    if (req.status !== 'PENDING') throw new ConflictException('This request has already been decided');
    if (req.requestedById === actorId) throw new ForbiddenException('You cannot approve a request you made yourself');
    if (req.kind !== 'VOUCHER') throw new BadRequestException('Unsupported request kind');

    // Idempotent by the voucher's own key: two approvers racing, or a retry after a failure, can never pay twice.
    const voucher = await this.vouchers.create(req.payload as unknown as CreateVoucherDto, req.requestedById);
    const flipped = await this.prisma.approvalRequest.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: 'APPROVED', decidedById: actorId, decidedAt: new Date(), resultId: voucher.id },
    });
    if (flipped.count > 0) {
      await this.audit.record({ userId: actorId, action: 'APPROVE_REQUEST', entity: 'ApprovalRequest', entityId: id, newData: { number: req.number, voucherId: voucher.id, requestedById: req.requestedById } });
    }
    return this.get(id);
  }

  async reject(id: string, note: string, actor: AuthUser | string) {
    const actorId = typeof actor === 'string' ? actor : actor.id;
    await this.get(id, actor);
    const flipped = await this.prisma.approvalRequest.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: 'REJECTED', decidedById: actorId, decidedAt: new Date(), decisionNote: note },
    });
    if (flipped.count === 0) {
      await this.get(id); // 404 if unknown
      throw new ConflictException('This request has already been decided');
    }
    await this.audit.record({ userId: actorId, action: 'REJECT_REQUEST', entity: 'ApprovalRequest', entityId: id, reason: note });
    return this.get(id);
  }
}
