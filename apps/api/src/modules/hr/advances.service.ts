import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { roundMoney } from '@erp/accounting-engine';
import { PageParams } from '../../common/utils/pagination';
import { AuthUser, branchScope } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../database/prisma.service';
import { currentTenant } from '../../database/tenant-context';
import { SystemAccountsService } from '../accounting/accounts/system-accounts.service';
import { AuditService } from '../audit/audit.service';
import { toDate } from '../accounting/dto/journal.dto';
import { VoucherTypeDto } from '../treasury/dto/treasury.dto';
import { VouchersService } from '../treasury/vouchers.service';
import { CreateAdvanceDto } from './dto/hr.dto';

@Injectable()
export class AdvancesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly vouchers: VouchersService,
    private readonly accounts: SystemAccountsService,
    private readonly audit: AuditService,
  ) {}

  /** Pays and registers an employee advance atomically with its voucher and journal entry. */
  async create(dto: CreateAdvanceDto, actor: AuthUser | string) {
    const actorId = typeof actor === 'string' ? actor : actor.id;
    const branch = typeof actor === 'string' ? null : branchScope(actor);
    const amount = roundMoney(dto.amount);
    const monthly = roundMoney(dto.monthlyDeduction);
    if (amount.lte(0) || monthly.lte(0)) throw new BadRequestException('Amounts must be greater than zero');
    if (monthly.gt(amount)) throw new BadRequestException('Monthly deduction cannot exceed the advance');

    let result: {
      advance: Awaited<ReturnType<Prisma.TransactionClient['employeeAdvance']['create']>>;
      voucher: Awaited<ReturnType<VouchersService['createWithinTransaction']>>['voucher'] | null;
      voucherCreated: boolean;
      created: boolean;
    };
    try {
      result = await this.prisma.$transaction(async (tx) => {
        const prior = await tx.employeeAdvance.findUnique({ where: { idempotencyKey: dto.idempotencyKey } });
        if (prior) {
          if (branch) {
            const priorEmployee = await tx.employee.findUnique({ where: { id: prior.employeeId }, select: { branchId: true } });
            if (!priorEmployee || priorEmployee.branchId !== branch) throw new NotFoundException('Advance not found');
          }
          return { advance: prior, voucher: null, voucherCreated: false, created: false };
        }

        const employee = await tx.employee.findUnique({ where: { id: dto.employeeId } });
        if (!employee || !employee.isActive || (branch && employee.branchId !== branch)) throw new NotFoundException('Employee not found or inactive');

        // Serialize advance creation with payroll for the advance's accounting month.
        // A backdated advance must not be added after that month's payroll snapshot exists.
        const advanceDate = toDate(dto.date);
        const period = advanceDate.toISOString().slice(0, 7);
        const organizationId = currentTenant()?.organizationId ?? null;
        await tx.$queryRaw`SELECT 1 AS "locked" FROM pg_advisory_xact_lock(1, hashtext(COALESCE(${organizationId}, default_org_id()) || ':' || ${period}))`;
        if (await tx.payrollRun.findFirst({ where: { period } })) {
          throw new BadRequestException('Cannot create an advance dated in a month whose payroll has already been run');
        }

        if (branch) {
          const account = await tx.financialAccount.findUnique({ where: { id: dto.financialAccountId }, select: { branchId: true } });
          if (!account || account.branchId !== branch) throw new NotFoundException('Financial account not found');
        }
        const acc = await this.accounts.resolve(['EMPLOYEE_ADVANCES'], tx);
        const voucherResult = await this.vouchers.createWithinTransaction(
          tx,
          {
            idempotencyKey: `advance:${dto.idempotencyKey}`,
            type: VoucherTypeDto.PAYMENT,
            date: dto.date,
            amount: amount.toFixed(2),
            financialAccountId: dto.financialAccountId,
            counterAccountId: acc.EMPLOYEE_ADVANCES,
            description: `Advance to ${employee.code}`,
          },
          actorId,
        );
        const advance = await tx.employeeAdvance.create({
          data: {
            employeeId: employee.id,
            amount: amount.toFixed(2),
            monthlyDeduction: monthly.toFixed(2),
            advanceDate: voucherResult.voucher.voucherDate,
            voucherId: voucherResult.voucher.id,
            idempotencyKey: dto.idempotencyKey,
            note: dto.note,
            createdById: actorId,
          },
        });
        return {
          advance,
          voucher: voucherResult.voucher,
          voucherCreated: voucherResult.created,
          created: true,
        };
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const existing = await this.prisma.employeeAdvance.findUnique({ where: { idempotencyKey: dto.idempotencyKey } });
        if (existing) {
          if (branch) {
            const employee = await this.prisma.employee.findUnique({ where: { id: existing.employeeId }, select: { branchId: true } });
            if (!employee || employee.branchId !== branch) throw new NotFoundException('Advance not found');
          }
          return existing;
        }
      }
      throw e;
    }

    if (result.voucher && result.voucherCreated) {
      await this.vouchers.recordCreationAudit(result.voucher, VoucherTypeDto.PAYMENT, actorId);
    }
    if (result.created) {
      await this.audit.record({
        userId: actorId,
        action: 'CREATE',
        entity: 'EmployeeAdvance',
        entityId: result.advance.id,
        newData: { amount: result.advance.amount.toString() },
      });
    }
    return result.advance;
  }

  async list(p: PageParams, f: { employeeId?: string; status?: string }, user: AuthUser) {
    const branch = branchScope(user);
    const where = {
      ...(branch ? { employee: { branchId: branch } } : {}),
      ...(f.employeeId ? { employeeId: f.employeeId } : {}),
      ...(f.status === 'OPEN' || f.status === 'SETTLED' ? { status: f.status } : {}),
    } satisfies Prisma.EmployeeAdvanceWhereInput;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.employeeAdvance.findMany({ where, orderBy: { advanceDate: 'desc' }, skip: p.skip, take: p.pageSize }),
      this.prisma.employeeAdvance.count({ where }),
    ]);
    return { items, total, page: p.page, pageSize: p.pageSize };
  }
}
