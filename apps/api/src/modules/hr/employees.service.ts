import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PageParams } from '../../common/utils/pagination';
import { AuthUser, branchScope } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../database/prisma.service';
import { toDate } from '../accounting/dto/journal.dto';
import { AuditService } from '../audit/audit.service';
import { CreateEmployeeDto, UpdateEmployeeDto } from './dto/hr.dto';

@Injectable()
export class EmployeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async create(dto: CreateEmployeeDto, actor: AuthUser | string) {
    const actorId = typeof actor === 'string' ? actor : actor.id;
    const branchId = typeof actor === 'string' ? undefined : branchScope(actor) ?? undefined;
    const isSociallyInsured = dto.isSociallyInsured ?? true;
    const exemptionReason = dto.socialInsuranceExemptionReason?.trim() || null;
    if (!isSociallyInsured && !exemptionReason) throw new BadRequestException('A reason is required when the employee is not socially insured');
    if (await this.prisma.employee.findUnique({ where: { code: dto.code } })) throw new ConflictException('Code already exists');
    if (dto.userId) {
      const linkedUser = await this.prisma.user.findUnique({ where: { id: dto.userId }, select: { id: true, branchId: true } });
      if (!linkedUser || (branchId && linkedUser.branchId !== branchId)) throw new NotFoundException('User not found');
      if (await this.prisma.employee.findUnique({ where: { userId: dto.userId } })) throw new ConflictException('User is already linked to an employee');
    }
    await this.assertStructure(dto);
    const e = await this.prisma.employee.create({ data: { ...dto, branchId, hireDate: toDate(dto.hireDate), isSociallyInsured, socialInsuranceExemptionReason: isSociallyInsured ? null : exemptionReason } });
    await this.audit.record({ userId: actorId, action: 'CREATE', entity: 'Employee', entityId: e.id, newData: { code: e.code } });
    return e;
  }

  async update(id: string, dto: UpdateEmployeeDto, actor: AuthUser | string) {
    const actorId = typeof actor === 'string' ? actor : actor.id;
    const existing = await this.prisma.employee.findUnique({ where: { id } });
    if (typeof actor !== 'string') this.assertBranch(existing, actor);
    else if (!existing) throw new NotFoundException('Employee not found');
    await this.assertStructure(dto);
    const isSociallyInsured = dto.isSociallyInsured ?? existing.isSociallyInsured;
    const exemptionReason = dto.socialInsuranceExemptionReason !== undefined
      ? (dto.socialInsuranceExemptionReason?.trim() || null)
      : existing.socialInsuranceExemptionReason;
    if (!isSociallyInsured && !exemptionReason) throw new BadRequestException('A reason is required when the employee is not socially insured');
    const e = await this.prisma.employee.update({
      where: { id },
      data: { ...dto, isSociallyInsured, socialInsuranceExemptionReason: isSociallyInsured ? null : exemptionReason },
    });
    await this.audit.record({
      userId: actorId,
      action: 'UPDATE',
      entity: 'Employee',
      entityId: id,
      oldData: { baseSalary: existing.baseSalary.toString(), allowance: existing.allowance.toString(), isActive: existing.isActive, isSociallyInsured: existing.isSociallyInsured, insurableWage: existing.insurableWage?.toString() ?? null, socialInsuranceExemptionReason: existing.socialInsuranceExemptionReason },
      newData: dto as unknown as Prisma.InputJsonValue,
    });
    return e;
  }

  async list(p: PageParams, q: string | undefined, user: AuthUser) {
    const branch = branchScope(user);
    const where: Prisma.EmployeeWhereInput = {
      ...(branch ? { branchId: branch } : {}),
      ...(q ? { OR: [{ code: { contains: q, mode: 'insensitive' } }, { nameAr: { contains: q, mode: 'insensitive' } }, { nameEn: { contains: q, mode: 'insensitive' } }] } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.employee.findMany({
        where,
        orderBy: { code: 'asc' },
        skip: p.skip,
        take: p.pageSize,
        include: { department: { select: { nameAr: true, nameEn: true } }, shift: { select: { nameAr: true, nameEn: true } } },
      }),
      this.prisma.employee.count({ where }),
    ]);
    return { items, total, page: p.page, pageSize: p.pageSize };
  }

  async get(id: string, user: AuthUser) {
    const e = await this.prisma.employee.findUnique({ where: { id } });
    this.assertBranch(e, user);
    const advances = await this.prisma.employeeAdvance.aggregate({
      where: { employeeId: id, status: 'OPEN' },
      _sum: { amount: true, repaid: true },
    });
    const outstanding = Number(advances._sum.amount ?? 0) - Number(advances._sum.repaid ?? 0);
    return { ...e, outstandingAdvances: outstanding.toFixed(2) };
  }

  private async assertStructure(dto: { departmentId?: string; shiftId?: string }) {
    if (dto.departmentId && !(await this.prisma.department.findUnique({ where: { id: dto.departmentId }, select: { id: true } }))) throw new NotFoundException('Department not found');
    if (dto.shiftId && !(await this.prisma.shift.findUnique({ where: { id: dto.shiftId }, select: { id: true } }))) throw new NotFoundException('Shift not found');
  }

  private assertBranch(employee: { branchId: string | null } | null, user: AuthUser): asserts employee is { branchId: string | null } {
    const branch = branchScope(user);
    if (!employee || (branch && employee.branchId !== branch)) throw new NotFoundException('Employee not found');
  }
}
