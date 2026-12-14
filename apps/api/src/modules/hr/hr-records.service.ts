import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthUser } from '../../common/decorators/auth.decorators';
import { PageParams } from '../../common/utils/pagination';
import { PrismaService } from '../../database/prisma.service';
import { toDate } from '../accounting/dto/journal.dto';
import { AuditService } from '../audit/audit.service';
import { CreateEmployeeDto, HireApplicantDto } from './dto/hr.dto';
import { EmployeesService } from './employees.service';

const MONEY = /^\d{1,16}(\.\d{1,2})?$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY = /^\d{4}-\d{2}-\d{2}/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-9a-f][0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Row = Record<string, unknown> & { id: string };

interface Delegate {
  findMany(args: unknown): Promise<Row[]>;
  count(args: unknown): Promise<number>;
  findUnique(args: unknown): Promise<Row | null>;
  create(args: unknown): Promise<Row>;
  update(args: unknown): Promise<Row>;
  delete(args: unknown): Promise<Row>;
}

type FieldType = 'string' | 'int' | 'bool' | 'date' | 'uuid' | 'money' | 'time' | { enum: readonly string[] };

interface FieldSpec {
  type: FieldType;
  required?: boolean;
  /** Max length for strings, max value for integers. */
  max?: number;
  min?: number;
  /** Accepted on create only (identity of the record). */
  createOnly?: boolean;
  /** Prisma delegate name the uuid must exist in (checked inside the caller's tenant/branch scope). */
  ref?: string;
}

interface ResourceSpec {
  model: string;
  entity: string;
  fields: Record<string, FieldSpec>;
  search?: string[];
  filters?: string[];
  orderBy: Record<string, 'asc' | 'desc'>[];
  include?: Record<string, unknown>;
  /** Created and changed only through dedicated endpoints (promotions). */
  readOnly?: boolean;
  /** Throws when the row may not be deleted. */
  beforeDelete?: (row: Row, prisma: PrismaService) => Promise<void>;
}

const VACANCY_STATUS = ['OPEN', 'CLOSED'] as const;
const APPLICANT_STATUS = ['NEW', 'INTERVIEW', 'OFFER', 'HIRED', 'REJECTED'] as const;
const DOCUMENT_TYPES = ['NATIONAL_ID', 'CONTRACT', 'PASSPORT', 'CERTIFICATE', 'LICENSE', 'MEDICAL', 'OTHER'] as const;

const EMPLOYEE_BRIEF = { select: { code: true, nameAr: true, nameEn: true } };

export const HR_RESOURCES: Record<string, ResourceSpec> = {
  departments: {
    model: 'department',
    entity: 'Department',
    fields: {
      code: { type: 'string', required: true, max: 20, createOnly: true },
      nameAr: { type: 'string', required: true, max: 120 },
      nameEn: { type: 'string', max: 120 },
      parentId: { type: 'uuid', ref: 'department' },
      managerId: { type: 'uuid', ref: 'employee' },
      isActive: { type: 'bool' },
    },
    search: ['code', 'nameAr', 'nameEn'],
    orderBy: [{ code: 'asc' }],
    include: { parent: { select: { code: true, nameAr: true } }, _count: { select: { employees: true } } },
    beforeDelete: async (row, prisma) => {
      if ((await prisma.employee.count({ where: { departmentId: row.id } })) > 0) throw new ConflictException('Department has employees; reassign them first');
      if ((await prisma.department.count({ where: { parentId: row.id } })) > 0) throw new ConflictException('Department has sub-departments');
      if ((await prisma.jobVacancy.count({ where: { departmentId: row.id } })) > 0) throw new ConflictException('Department has job vacancies');
    },
  },
  shifts: {
    model: 'shift',
    entity: 'Shift',
    fields: {
      code: { type: 'string', required: true, max: 20, createOnly: true },
      nameAr: { type: 'string', required: true, max: 120 },
      nameEn: { type: 'string', max: 120 },
      startTime: { type: 'time', required: true },
      endTime: { type: 'time', required: true },
      graceMinutes: { type: 'int', min: 0, max: 240 },
      isActive: { type: 'bool' },
    },
    search: ['code', 'nameAr', 'nameEn'],
    orderBy: [{ code: 'asc' }],
    include: { _count: { select: { employees: true } } },
    beforeDelete: async (row, prisma) => {
      if ((await prisma.employee.count({ where: { shiftId: row.id } })) > 0) throw new ConflictException('Shift is assigned to employees; reassign them first');
    },
  },
  vacancies: {
    model: 'jobVacancy',
    entity: 'JobVacancy',
    fields: {
      title: { type: 'string', required: true, max: 120 },
      departmentId: { type: 'uuid', ref: 'department' },
      openings: { type: 'int', min: 1, max: 1000 },
      status: { type: { enum: VACANCY_STATUS } },
      description: { type: 'string', max: 2000 },
      openedAt: { type: 'date' },
      closedAt: { type: 'date' },
    },
    search: ['title'],
    filters: ['status', 'departmentId'],
    orderBy: [{ openedAt: 'desc' }, { createdAt: 'desc' }],
    include: { department: { select: { nameAr: true } }, _count: { select: { applicants: true } } },
  },
  applicants: {
    model: 'applicant',
    entity: 'Applicant',
    fields: {
      vacancyId: { type: 'uuid', required: true, createOnly: true, ref: 'jobVacancy' },
      nameAr: { type: 'string', required: true, max: 120 },
      phone: { type: 'string', max: 40 },
      email: { type: 'string', max: 120 },
      status: { type: { enum: APPLICANT_STATUS } },
      notes: { type: 'string', max: 2000 },
    },
    search: ['nameAr', 'phone', 'email'],
    filters: ['vacancyId', 'status'],
    orderBy: [{ appliedAt: 'desc' }],
    include: { vacancy: { select: { title: true, departmentId: true } } },
  },
  reviews: {
    model: 'performanceReview',
    entity: 'PerformanceReview',
    fields: {
      employeeId: { type: 'uuid', required: true, createOnly: true, ref: 'employee' },
      period: { type: 'string', required: true, max: 20, createOnly: true },
      score: { type: 'int', required: true, min: 0, max: 100 },
      strengths: { type: 'string', max: 2000 },
      improvements: { type: 'string', max: 2000 },
    },
    filters: ['employeeId', 'period'],
    orderBy: [{ createdAt: 'desc' }],
    include: { employee: EMPLOYEE_BRIEF },
  },
  documents: {
    model: 'employeeDocument',
    entity: 'EmployeeDocument',
    fields: {
      employeeId: { type: 'uuid', required: true, createOnly: true, ref: 'employee' },
      type: { type: { enum: DOCUMENT_TYPES }, required: true },
      title: { type: 'string', required: true, max: 160 },
      number: { type: 'string', max: 60 },
      issueDate: { type: 'date' },
      expiryDate: { type: 'date' },
      notes: { type: 'string', max: 1000 },
    },
    search: ['title', 'number'],
    filters: ['employeeId', 'type'],
    orderBy: [{ expiryDate: 'asc' }, { createdAt: 'desc' }],
    include: { employee: EMPLOYEE_BRIEF },
  },
  promotions: {
    model: 'promotion',
    entity: 'Promotion',
    fields: {},
    filters: ['employeeId', 'status'],
    orderBy: [{ createdAt: 'desc' }],
    include: { employee: EMPLOYEE_BRIEF },
    readOnly: true,
    beforeDelete: async (row) => {
      if (row.status !== 'PENDING') throw new ConflictException('Only pending promotions can be deleted');
    },
  },
};

function fieldError(name: string, message: string): BadRequestException {
  return new BadRequestException(`${name}: ${message}`);
}

/** Validates and normalizes one input value; `undefined` means "not provided". */
function parseField(name: string, spec: FieldSpec, raw: unknown): unknown {
  if (raw === undefined) return undefined;
  if (raw === null || raw === '') {
    if (spec.required) throw fieldError(name, 'is required');
    return null;
  }
  const t = spec.type;
  if (typeof t === 'object') {
    if (typeof raw !== 'string' || !t.enum.includes(raw)) throw fieldError(name, `must be one of ${t.enum.join(', ')}`);
    return raw;
  }
  switch (t) {
    case 'string': {
      if (typeof raw !== 'string') throw fieldError(name, 'must be text');
      const v = raw.trim();
      if (!v) {
        if (spec.required) throw fieldError(name, 'is required');
        return null;
      }
      if (v.length > (spec.max ?? 200)) throw fieldError(name, `is longer than ${spec.max ?? 200} characters`);
      return v;
    }
    case 'int': {
      const n = Number(raw);
      if (!Number.isInteger(n)) throw fieldError(name, 'must be a whole number');
      if (spec.min !== undefined && n < spec.min) throw fieldError(name, `must be at least ${spec.min}`);
      if (spec.max !== undefined && n > spec.max) throw fieldError(name, `must be at most ${spec.max}`);
      return n;
    }
    case 'bool':
      if (typeof raw !== 'boolean') throw fieldError(name, 'must be true or false');
      return raw;
    case 'date': {
      if (typeof raw !== 'string' || !DAY.test(raw)) throw fieldError(name, 'must be a date (YYYY-MM-DD)');
      const d = toDate(raw);
      if (Number.isNaN(d.getTime())) throw fieldError(name, 'is not a valid date');
      return d;
    }
    case 'uuid':
      if (typeof raw !== 'string' || !UUID.test(raw)) throw fieldError(name, 'must be an id');
      return raw;
    case 'money':
      if (!MONEY.test(String(raw))) throw fieldError(name, 'must be an amount with up to 2 decimals');
      return String(raw);
    case 'time':
      if (typeof raw !== 'string' || !TIME.test(raw)) throw fieldError(name, 'must be a time (HH:mm)');
      return raw;
  }
}

@Injectable()
export class HrRecordsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly employees: EmployeesService,
  ) {}

  private spec(resource: string): ResourceSpec {
    const spec = HR_RESOURCES[resource];
    if (!spec) throw new NotFoundException('Unknown HR resource');
    return spec;
  }

  private delegate(model: string): Delegate {
    return (this.prisma as unknown as Record<string, Delegate>)[model];
  }

  private parse(spec: ResourceSpec, body: Record<string, unknown>, mode: 'create' | 'update'): Record<string, unknown> {
    const data: Record<string, unknown> = {};
    for (const [name, field] of Object.entries(spec.fields)) {
      if (mode === 'update' && field.createOnly) continue;
      const value = parseField(name, field, body[name]);
      if (value === undefined) {
        if (mode === 'create' && field.required) throw fieldError(name, 'is required');
        continue;
      }
      data[name] = value;
    }
    return data;
  }

  /** Referenced rows must be visible to the caller (tenant and branch scoping apply to these lookups). */
  private async assertRefs(spec: ResourceSpec, data: Record<string, unknown>): Promise<void> {
    for (const [name, field] of Object.entries(spec.fields)) {
      const id = data[name];
      if (!field.ref || typeof id !== 'string') continue;
      const found = await this.delegate(field.ref).findUnique({ where: { id }, select: { id: true } });
      if (!found) throw fieldError(name, 'was not found');
    }
  }

  /** A department may not become its own ancestor. */
  private async assertNoCycle(id: string | undefined, parentId: unknown): Promise<void> {
    if (!id || typeof parentId !== 'string') return;
    let cursor: string | null = parentId;
    for (let depth = 0; cursor && depth < 50; depth += 1) {
      if (cursor === id) throw fieldError('parentId', 'would create a loop in the department tree');
      const parent: Row | null = await this.delegate('department').findUnique({ where: { id: cursor }, select: { id: true, parentId: true } });
      cursor = (parent?.parentId as string | null | undefined) ?? null;
    }
  }

  private conflict(e: unknown): never {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('A record with the same unique value already exists');
    throw e;
  }

  async list(resource: string, p: PageParams, query: Record<string, string | undefined>) {
    const spec = this.spec(resource);
    const where: Record<string, unknown> = {};
    for (const key of spec.filters ?? []) if (query[key]) where[key] = query[key];
    const q = query.q?.trim();
    if (q && spec.search?.length) where.OR = spec.search.map((f) => ({ [f]: { contains: q, mode: 'insensitive' } }));
    const d = this.delegate(spec.model);
    const [items, total] = await Promise.all([
      d.findMany({ where, orderBy: spec.orderBy, include: spec.include, skip: p.skip, take: p.pageSize }),
      d.count({ where }),
    ]);
    return { items, total, page: p.page, pageSize: p.pageSize };
  }

  async create(resource: string, body: Record<string, unknown>, user: AuthUser) {
    if (resource === 'promotions') return this.createPromotion(body, user);
    const spec = this.spec(resource);
    if (spec.readOnly) throw new BadRequestException('This resource cannot be created here');
    const data = this.parse(spec, body, 'create');
    await this.assertRefs(spec, data);
    if (resource === 'departments') await this.assertNoCycle(undefined, data.parentId);
    if (resource === 'reviews') data.reviewerId = user.id;
    if (resource === 'vacancies' && data.status === 'CLOSED' && !data.closedAt) data.closedAt = toDate(new Date().toISOString());
    try {
      const row = await this.delegate(spec.model).create({ data, include: spec.include });
      await this.audit.record({ userId: user.id, action: 'CREATE', entity: spec.entity, entityId: row.id, newData: JSON.parse(JSON.stringify(data)) });
      return row;
    } catch (e) {
      return this.conflict(e);
    }
  }

  async update(resource: string, id: string, body: Record<string, unknown>, user: AuthUser) {
    const spec = this.spec(resource);
    if (spec.readOnly) throw new BadRequestException('This resource cannot be edited here');
    const d = this.delegate(spec.model);
    const existing = await d.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Record not found');
    const data = this.parse(spec, body, 'update');
    await this.assertRefs(spec, data);
    if (resource === 'departments') await this.assertNoCycle(id, data.parentId);
    if (resource === 'vacancies') {
      const status = (data.status as string | undefined) ?? (existing.status as string);
      if (status === 'CLOSED' && !existing.closedAt && data.closedAt === undefined) data.closedAt = toDate(new Date().toISOString());
      if (status === 'OPEN') data.closedAt = null;
    }
    try {
      const row = await d.update({ where: { id }, data, include: spec.include });
      await this.audit.record({
        userId: user.id,
        action: 'UPDATE',
        entity: spec.entity,
        entityId: id,
        oldData: JSON.parse(JSON.stringify(existing)),
        newData: JSON.parse(JSON.stringify(data)),
      });
      return row;
    } catch (e) {
      return this.conflict(e);
    }
  }

  async remove(resource: string, id: string, user: AuthUser) {
    const spec = this.spec(resource);
    const d = this.delegate(spec.model);
    const existing = await d.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Record not found');
    if (spec.beforeDelete) await spec.beforeDelete(existing, this.prisma);
    await d.delete({ where: { id } });
    await this.audit.record({ userId: user.id, action: 'DELETE', entity: spec.entity, entityId: id, oldData: JSON.parse(JSON.stringify(existing)) });
    return { deleted: true };
  }

  // ---- promotions: proposed first, applied to the employee only when approved ----

  private async createPromotion(body: Record<string, unknown>, user: AuthUser) {
    const fields: Record<string, FieldSpec> = {
      employeeId: { type: 'uuid', required: true },
      toTitle: { type: 'string', required: true, max: 80 },
      newSalary: { type: 'money', required: true },
      effectiveDate: { type: 'date', required: true },
      reason: { type: 'string', max: 1000 },
    };
    const data = this.parse({ ...HR_RESOURCES.promotions, fields }, body, 'create');
    const employee = await this.prisma.employee.findUnique({ where: { id: data.employeeId as string } });
    if (!employee || !employee.isActive) throw new NotFoundException('Employee not found or inactive');
    if (await this.prisma.promotion.count({ where: { employeeId: employee.id, status: 'PENDING' } })) {
      throw new ConflictException('This employee already has a pending promotion');
    }
    const row = await this.prisma.promotion.create({
      data: {
        employeeId: employee.id,
        fromTitle: employee.jobTitle,
        toTitle: data.toTitle as string,
        oldSalary: employee.baseSalary,
        newSalary: data.newSalary as string,
        effectiveDate: data.effectiveDate as Date,
        reason: (data.reason as string | null | undefined) ?? null,
      },
      include: { employee: EMPLOYEE_BRIEF },
    });
    await this.audit.record({ userId: user.id, action: 'CREATE', entity: 'Promotion', entityId: row.id, newData: { employeeId: employee.id, toTitle: row.toTitle, newSalary: String(row.newSalary) } });
    return row;
  }

  async decidePromotion(id: string, approve: boolean, user: AuthUser) {
    const result = await this.prisma.$transaction(async (tx) => {
      const promotion = await tx.promotion.findUnique({ where: { id } });
      if (!promotion) throw new NotFoundException('Promotion not found');
      if (promotion.status !== 'PENDING') throw new ConflictException('Promotion was already decided');
      if (approve) {
        const employee = await tx.employee.findUnique({ where: { id: promotion.employeeId } });
        if (!employee || !employee.isActive) throw new BadRequestException('Employee not found or inactive');
        await tx.employee.update({ where: { id: employee.id }, data: { jobTitle: promotion.toTitle, baseSalary: promotion.newSalary } });
      }
      return tx.promotion.update({
        where: { id },
        data: { status: approve ? 'APPROVED' : 'REJECTED', decidedById: user.id, decidedAt: new Date() },
        include: { employee: EMPLOYEE_BRIEF },
      });
    });
    await this.audit.record({ userId: user.id, action: approve ? 'APPROVE' : 'REJECT', entity: 'Promotion', entityId: id, newData: { status: result.status } });
    return result;
  }

  // ---- applicants: hiring creates the employee file and closes the application ----

  async hireApplicant(id: string, dto: HireApplicantDto, user: AuthUser) {
    const applicant = await this.prisma.applicant.findUnique({ where: { id }, include: { vacancy: { select: { title: true, departmentId: true } } } });
    if (!applicant) throw new NotFoundException('Applicant not found');
    if (applicant.status === 'HIRED') throw new ConflictException('Applicant is already hired');
    if (applicant.status === 'REJECTED') throw new ConflictException('Applicant was rejected');

    const employee = await this.employees.create(
      {
        code: dto.code,
        nameAr: applicant.nameAr,
        phone: applicant.phone ?? undefined,
        hireDate: dto.hireDate,
        baseSalary: dto.baseSalary,
        jobTitle: dto.jobTitle ?? applicant.vacancy.title,
        departmentId: dto.departmentId ?? applicant.vacancy.departmentId ?? undefined,
        shiftId: dto.shiftId,
      } as CreateEmployeeDto,
      user,
    );
    const note = `Employee ${employee.code}`;
    const updated = await this.prisma.applicant.update({
      where: { id },
      data: { status: 'HIRED', notes: applicant.notes ? `${applicant.notes}\n${note}` : note },
    });
    await this.audit.record({ userId: user.id, action: 'HIRE', entity: 'Applicant', entityId: id, newData: { employeeId: employee.id, code: employee.code } });
    return { applicant: updated, employee };
  }
}
