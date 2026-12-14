import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Decimal, JournalLineInput, dec, roundMoney } from '@erp/accounting-engine';
import { AuthUser, branchScope } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../database/prisma.service';
import { currentTenant, withOrganizationScope } from '../../database/tenant-context';
import { SystemAccountsService } from '../accounting/accounts/system-accounts.service';
import { toDate } from '../accounting/dto/journal.dto';
import { JournalPostingService } from '../accounting/journal/journal-posting.service';
import { AuditService } from '../audit/audit.service';
import { VoucherTypeDto } from '../treasury/dto/treasury.dto';
import { VouchersService } from '../treasury/vouchers.service';
import { PayPayrollDto } from './dto/hr.dto';
import { absentDaysOf, advanceEligibilityFilter, computePayLine, endOfServiceGratuity } from './payroll-calc';

@Injectable()
export class PayrollService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly posting: JournalPostingService,
    private readonly accounts: SystemAccountsService,
    private readonly vouchers: VouchersService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Runs the month's payroll once: Dr Salaries (net of absence) / Cr Employee Advances (recovered) / Cr Accrued Liabilities (net pay).
   * Repaying advances and posting the journal happen in one transaction with the run itself.
   */
  async run(period: string, actor: AuthUser | string) {
    const actorId = typeof actor === 'string' ? actor : actor.id;
    if (typeof actor !== 'string' && branchScope(actor)) throw new ForbiddenException('Payroll must be run at organization level');
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw new BadRequestException('period must be YYYY-MM');
    const tenant = currentTenant();
    if (tenant?.branchId) throw new ForbiddenException('Payroll must be run at organization level, not from a branch-restricted session');
    if (tenant?.bypass && !tenant.organizationId) throw new ForbiddenException('Select an organization before running payroll');
    const organizationId = tenant?.organizationId ?? null;
    const monthStart = toDate(`${period}-01`);
    const monthEnd = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 0));
    const today = toDate(new Date().toISOString());
    // The current month is booked as of today, so the figures show up in today's statements.
    const bookingDate = monthEnd > today ? today : monthEnd;
    if (monthStart > today) throw new BadRequestException('Cannot run payroll for a future month');

    let run;
    try {
      run = await withOrganizationScope(organizationId, () => this.prisma.$transaction(async (tx) => {
        // Serialize payroll with attendance/leave writes for this organization and month.
        await tx.$queryRaw`SELECT 1 AS "locked" FROM pg_advisory_xact_lock(1, hashtext(COALESCE(${organizationId}, default_org_id()) || ':' || ${period}))`;
        if (await tx.payrollRun.findFirst({ where: { period } })) throw new ConflictException('Payroll for this month already exists for this organization');
        // The organization+period unique index is the final guard against duplicate runs.
        const employees = await tx.employee.findMany({ where: { isActive: true, hireDate: { lte: monthEnd } }, orderBy: { code: 'asc' } });
        if (employees.length === 0) throw new BadRequestException('No active employees to pay');

        const created = await tx.payrollRun.create({ data: { period, totalGross: '0', totalDeductions: '0', totalNet: '0', createdById: actorId } });
        let expense = new Decimal(0);
        let advances = new Decimal(0);
        let socialInsurance = new Decimal(0);
        let employerSocialInsurance = new Decimal(0);
        let incomeTax = new Decimal(0);
        let net = new Decimal(0);
        const lines: Prisma.PayrollLineCreateManyInput[] = [];

        for (const e of employees) {
          const [attendance, unpaid, open] = await Promise.all([
            tx.attendance.count({ where: { employeeId: e.id, status: 'ABSENT', date: { gte: monthStart, lte: monthEnd } } }),
            tx.leaveRequest.findMany({ where: { employeeId: e.id, type: 'UNPAID', status: 'APPROVED', fromDate: { lte: monthEnd }, toDate: { gte: monthStart } } }),
            tx.employeeAdvance.findMany({ where: { employeeId: e.id, status: 'OPEN', ...advanceEligibilityFilter(monthEnd) }, orderBy: { advanceDate: 'asc' } }),
          ]);
          const absent = absentDaysOf(attendance, unpaid, monthStart, monthEnd);
          const calc = computePayLine({
            baseSalary: e.baseSalary.toString(),
            allowance: e.allowance.toString(),
            absentDays: absent,
            insurableWage: e.insurableWage?.toString() ?? e.baseSalary.toString(),
            isSociallyInsured: e.isSociallyInsured,
            advances: open.map((a) => ({ id: a.id, remaining: dec(a.amount.toString()).minus(a.repaid.toString()).toFixed(2), monthly: a.monthlyDeduction.toString() })),
          });
          for (const r of calc.repayments) {
            const adv = open.find((a) => a.id === r.id)!;
            const repaid = dec(adv.repaid.toString()).plus(r.amount);
            await tx.employeeAdvance.update({
              where: { id: adv.id },
              data: { repaid: repaid.toFixed(2), status: repaid.gte(adv.amount.toString()) ? 'SETTLED' : 'OPEN' },
            });
          }
          expense = expense.plus(calc.expense);
          advances = advances.plus(calc.advanceDeduction);
          socialInsurance = socialInsurance.plus(calc.socialInsurance);
          employerSocialInsurance = employerSocialInsurance.plus(calc.employerSocialInsurance);
          incomeTax = incomeTax.plus(calc.incomeTax);
          net = net.plus(calc.net);
          lines.push({
            runId: created.id,
            employeeId: e.id,
            baseSalary: e.baseSalary.toString(),
            allowance: e.allowance.toString(),
            absentDays: absent,
            absenceDeduction: calc.absenceDeduction.toFixed(2),
            advanceDeduction: calc.advanceDeduction.toFixed(2),
            socialInsurance: calc.socialInsurance.toFixed(2),
            employerSocialInsurance: calc.employerSocialInsurance.toFixed(2),
            insurableWage: calc.insurableWage.toFixed(2),
            isSociallyInsured: calc.isSociallyInsured,
            incomeTax: calc.incomeTax.toFixed(2),
            netPay: calc.net.toFixed(2),
          });
        }
        await tx.payrollLine.createMany({ data: lines });

        const acc = await this.accounts.resolve([
          'SALARIES_EXPENSE', 'EMPLOYEE_ADVANCES', 'ACCRUED_LIABILITIES',
          'SOCIAL_INSURANCE_EXPENSE', 'SOCIAL_INSURANCE_PAYABLE',
        ], tx);
        const journalLines: JournalLineInput[] = [{ accountId: acc.SALARIES_EXPENSE, debit: expense, credit: 0 }];
        if (employerSocialInsurance.gt(0)) {
          journalLines.push({ accountId: acc.SOCIAL_INSURANCE_EXPENSE, debit: employerSocialInsurance, credit: 0 });
        }
        if (advances.gt(0)) journalLines.push({ accountId: acc.EMPLOYEE_ADVANCES, debit: 0, credit: advances });
        const liabilities = net.plus(incomeTax);
        if (liabilities.gt(0)) journalLines.push({ accountId: acc.ACCRUED_LIABILITIES, debit: 0, credit: liabilities });
        const socialTotal = socialInsurance.plus(employerSocialInsurance);
        if (socialTotal.gt(0)) journalLines.push({ accountId: acc.SOCIAL_INSURANCE_PAYABLE, debit: 0, credit: socialTotal });
        const { entry } = await this.posting.post(
          {
            entryDate: bookingDate,
            description: `Payroll ${period}`,
            source: 'PAYROLL',
            sourceId: created.id,
            idempotencyKey: `journal:payroll:${created.id}`,
            createdById: actorId,
            lines: journalLines,
          },
          tx,
        );
        return tx.payrollRun.update({
          where: { id: created.id },
          data: {
            totalGross: roundMoney(expense).toFixed(2),
            totalDeductions: roundMoney(advances.plus(socialInsurance).plus(incomeTax)).toFixed(2),
            totalEmployerSocialInsurance: roundMoney(employerSocialInsurance).toFixed(2),
            totalNet: roundMoney(net).toFixed(2),
            journalEntryId: entry.id,
          },
          include: { lines: true },
        });
      }));
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('Payroll for this month already exists for this organization');
      throw e;
    }
    await withOrganizationScope(organizationId, () => this.audit.record({ userId: actorId, action: 'RUN_PAYROLL', entity: 'PayrollRun', entityId: run.id, newData: { period, net: run.totalNet.toString() } }));
    return run;
  }

  /** Pays the month's net salaries in one voucher; voucher and run status commit atomically. */
  async pay(id: string, dto: PayPayrollDto, actor: AuthUser | string) {
    const actorId = typeof actor === 'string' ? actor : actor.id;
    if (typeof actor !== 'string' && branchScope(actor)) throw new ForbiddenException('Payroll payments must be made at organization level');
    const tenant = currentTenant();
    if (tenant?.branchId) throw new ForbiddenException('Payroll payments must be made at organization level');
    if (tenant?.bypass && !tenant.organizationId) throw new ForbiddenException('Select an organization before paying payroll');
    const organizationId = tenant?.organizationId ?? null;

    let result: Awaited<ReturnType<PayrollService['payWithinTransaction']>>;
    try {
      result = await this.payWithinTransaction(id, dto, actorId, organizationId);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const existing = await withOrganizationScope(organizationId, () => this.prisma.payrollRun.findUnique({ where: { id } }));
        if (existing?.status === 'PAID' && existing.paymentVoucherId) return existing;
      }
      throw e;
    }

    if (result.voucherCreated) await withOrganizationScope(organizationId, () => this.vouchers.recordCreationAudit(result.voucher, VoucherTypeDto.PAYMENT, actorId));
    if (!result.alreadyPaid) {
      await withOrganizationScope(organizationId, () =>
        this.audit.record({ userId: actorId, action: 'PAY_PAYROLL', entity: 'PayrollRun', entityId: id, newData: { voucherId: result.voucher.id } }),
      );
    }
    return result.run;
  }

  private async payWithinTransaction(id: string, dto: PayPayrollDto, actorId: string, organizationId: string | null) {
    return withOrganizationScope(organizationId, () => this.prisma.$transaction(async (tx) => {
      const run = await tx.payrollRun.findUnique({ where: { id } });
      if (!run) throw new NotFoundException('Payroll run not found');
      const total = dec(run.totalNet.toString());
      if (total.lte(0)) throw new BadRequestException('Nothing to pay');

      const acc = await this.accounts.resolve(['ACCRUED_LIABILITIES'], tx);
      const voucherResult = await this.vouchers.createWithinTransaction(
        tx,
        {
          idempotencyKey: `payroll-pay:${run.id}`,
          type: VoucherTypeDto.PAYMENT,
          date: dto.date,
          amount: total.toFixed(2),
          financialAccountId: dto.financialAccountId,
          counterAccountId: acc.ACCRUED_LIABILITIES,
          description: `Salaries ${run.period}`,
        },
        actorId,
      );
      if (run.paymentVoucherId && run.paymentVoucherId !== voucherResult.voucher.id) {
        throw new ConflictException('Payroll already references a different payment voucher');
      }
      const updated = await tx.payrollRun.update({
        where: { id },
        data: { status: 'PAID', paymentVoucherId: voucherResult.voucher.id },
      });
      return { run: updated, voucher: voucherResult.voucher, voucherCreated: voucherResult.created, alreadyPaid: run.status === 'PAID' };
    }));
  }

  /** Egyptian end-of-service gratuity preview: one month per completed year, prorated for the rest. */
  async previewEndOfService(employeeId: string, terminationDate: string, user: AuthUser) {
    const employee = await this.prisma.employee.findUnique({ where: { id: employeeId } });
    const branch = branchScope(user);
    if (!employee || (branch && employee.branchId !== branch)) throw new NotFoundException('Employee not found');
    const result = endOfServiceGratuity({
      hireDate: employee.hireDate,
      terminationDate: toDate(terminationDate),
      lastMonthlySalary: employee.baseSalary.plus(employee.allowance).toString(),
    });
    return {
      employeeId,
      hireDate: employee.hireDate,
      terminationDate: toDate(terminationDate),
      completedYears: result.completedYears,
      partialDays: result.partialDays,
      amount: result.amount.toFixed(2),
    };
  }

  /** Terminates an employee and posts the gratuity provision: Dr expense / Cr provision. */
  async endOfService(employeeId: string, dto: { terminationDate: string; idempotencyKey: string }, actor: AuthUser | string) {
    const actorId = typeof actor === 'string' ? actor : actor.id;
    const branch = typeof actor === 'string' ? null : branchScope(actor);
    const tenant = currentTenant();
    if (tenant?.bypass && !tenant.organizationId) throw new ForbiddenException('Select an organization before processing end of service');
    const organizationId = tenant?.organizationId ?? null;
    const terminationDate = toDate(dto.terminationDate);
    const idempotencyKey = `end-of-service:${employeeId}:${dto.idempotencyKey}`;

    const work = () => this.prisma.$transaction(async (tx) => {
      // Serialize concurrent termination requests for the same employee.
      await tx.$queryRaw`SELECT 1 AS "locked" FROM pg_advisory_xact_lock(0, hashtext(${employeeId}))`;
      const employee = await tx.employee.findUnique({ where: { id: employeeId } });
      if (!employee || (branch && employee.branchId !== branch)) throw new NotFoundException('Employee not found');
      const payrollPeriod = dto.terminationDate.slice(0, 7);
      const employeeOrganizationId = employee.organizationId ?? organizationId;
      await tx.$queryRaw`SELECT 1 AS "locked" FROM pg_advisory_xact_lock(1, hashtext(COALESCE(${employeeOrganizationId}, default_org_id()) || ':' || ${payrollPeriod}))`;
      const advances = await tx.employeeAdvance.aggregate({
        where: { employeeId, status: 'OPEN' },
        _sum: { amount: true, repaid: true },
      });
      const outstandingAdvances = dec(advances._sum.amount?.toString() ?? '0').minus(advances._sum.repaid?.toString() ?? '0');
      if (outstandingAdvances.gt(0)) {
        throw new ConflictException('Settle outstanding employee advances before processing end of service');
      }

      const gratuity = endOfServiceGratuity({
        hireDate: employee.hireDate,
        terminationDate,
        lastMonthlySalary: employee.baseSalary.plus(employee.allowance).toString(),
      });
      const amount = dec(gratuity.amount.toFixed(2));
      if (amount.lte(0)) throw new BadRequestException('No end-of-service gratuity is due');

      if (employee.terminationDate) {
        const sameDate = employee.terminationDate.getTime() === terminationDate.getTime();
        const existing = sameDate
          ? await tx.journalEntry.findUnique({ where: { idempotencyKey } })
          : null;
        if (existing) {
          return { employee, entry: existing, amount: amount.toFixed(2), created: false, organizationId: employee.organizationId };
        }
        throw new ConflictException('End-of-service already processed for this employee');
      }

      const acc = await this.accounts.resolve(['END_OF_SERVICE_EXPENSE', 'END_OF_SERVICE_PAYABLE'], tx);
      const posted = await this.posting.post(
        {
          entryDate: terminationDate,
          description: `End of service - ${employee.code}`,
          source: 'END_OF_SERVICE',
          sourceId: employeeId,
          idempotencyKey,
          createdById: actorId,
          lines: [
            { accountId: acc.END_OF_SERVICE_EXPENSE, debit: amount, credit: 0 },
            { accountId: acc.END_OF_SERVICE_PAYABLE, debit: 0, credit: amount },
          ],
        },
        tx,
      );
      const updated = await tx.employee.update({
        where: { id: employeeId },
        data: { isActive: false, terminationDate },
      });
      return {
        employee: updated,
        entry: posted.entry,
        amount: amount.toFixed(2),
        created: posted.created,
        organizationId: employeeOrganizationId,
      };
    });

    const result = tenant?.bypass
      ? await withOrganizationScope(organizationId, work)
      : await work();
    if (result.created) {
      await withOrganizationScope(result.organizationId, () =>
        this.audit.record({
          userId: actorId,
          action: 'END_OF_SERVICE',
          entity: 'Employee',
          entityId: employeeId,
          newData: { amount: result.amount, journalEntryId: result.entry.id },
        }),
      );
    }
    return { employee: result.employee, entry: result.entry, amount: result.amount };
  }

  async list(user: AuthUser) {
    if (branchScope(user)) throw new ForbiddenException('Payroll reports are available at organization level only');
    return this.prisma.payrollRun.findMany({ orderBy: { period: 'desc' } });
  }

  async get(id: string, user: AuthUser) {
    if (branchScope(user)) throw new ForbiddenException('Payroll reports are available at organization level only');
    const run = await this.prisma.payrollRun.findUnique({ where: { id }, include: { lines: { include: { employee: { select: { code: true, nameAr: true, nameEn: true } } } } } });
    if (!run) throw new NotFoundException('Payroll run not found');
    return run;
  }
}
