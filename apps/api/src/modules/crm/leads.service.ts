import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CrmLeadStage, Prisma } from '@prisma/client';
import { AuthUser } from '../../common/decorators/auth.decorators';
import { repScope } from '../../common/rep-scope';
import { PageParams } from '../../common/utils/pagination';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CrmAccessService } from './crm-access.service';
import { ConvertLeadDto, CreateLeadDto, UpdateLeadDto } from './dto/crm.dto';

@Injectable()
export class LeadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CrmAccessService,
    private readonly audit: AuditService,
  ) {}

  async scope(user: AuthUser): Promise<Prisma.CrmLeadWhereInput> {
    return (await repScope(this.prisma, user)).restricted ? { assignedToId: user.id } : {};
  }

  async list(p: PageParams, f: { stage?: string; q?: string }, user: AuthUser) {
    const and: Prisma.CrmLeadWhereInput[] = [await this.scope(user)];
    if (f.stage && f.stage in CrmLeadStage) and.push({ stage: f.stage as CrmLeadStage });
    if (f.q) {
      and.push({
        OR: [
          { name: { contains: f.q, mode: 'insensitive' } },
          { contactName: { contains: f.q, mode: 'insensitive' } },
          { phone: { contains: f.q } },
        ],
      });
    }
    const where = { AND: and };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.crmLead.findMany({ where, orderBy: { createdAt: 'desc' }, skip: p.skip, take: p.pageSize }),
      this.prisma.crmLead.count({ where }),
    ]);
    return { items: await this.access.withAssigneeNames(rows), total, page: p.page, pageSize: p.pageSize };
  }

  async create(dto: CreateLeadDto, user: AuthUser) {
    const lead = await this.prisma.crmLead.create({
      data: { ...dto, ...(await this.access.ownership(dto.assignedToId, user)), createdById: user.id },
    });
    await this.audit.record({ userId: user.id, action: 'CREATE', entity: 'CrmLead', entityId: lead.id, newData: { name: lead.name } });
    return lead;
  }

  async update(id: string, dto: UpdateLeadDto, user: AuthUser) {
    const current = await this.find(id, user);
    if (current.customerId) throw new ConflictException('A converted lead can no longer change');
    if (dto.stage === 'WON') throw new BadRequestException('Convert the lead to a customer to mark it as won');
    if (dto.stage === 'LOST' && !(dto.lostReason?.trim() || current.lostReason)) throw new BadRequestException('State why the lead was lost');
    if (dto.assignedToId) await this.access.assignee(dto.assignedToId, user);
    const lead = await this.prisma.crmLead.update({ where: { id }, data: dto });
    await this.audit.record({ userId: user.id, action: 'UPDATE', entity: 'CrmLead', entityId: id, oldData: { stage: current.stage }, newData: { stage: lead.stage } });
    return lead;
  }

  async convert(id: string, dto: ConvertLeadDto, user: AuthUser) {
    const lead = await this.find(id, user);
    const customer = await this.prisma.$transaction(async (tx) => {
      if (await tx.customer.findFirst({ where: { code: dto.code }, select: { id: true } })) throw new ConflictException('Customer code already exists');
      const created = await tx.customer.create({ data: { code: dto.code, nameAr: lead.name, phone: lead.phone } });
      const claimed = await tx.crmLead.updateMany({ where: { id, customerId: null }, data: { customerId: created.id, stage: 'WON', lostReason: null } });
      if (claimed.count !== 1) throw new ConflictException('This lead was already converted');
      await tx.crmActivity.updateMany({ where: { leadId: id }, data: { customerId: created.id } });
      return created;
    });
    await this.audit.record({ userId: user.id, action: 'CONVERT', entity: 'CrmLead', entityId: id, newData: { customerId: customer.id, code: customer.code } });
    return customer;
  }

  async find(id: string, user: AuthUser) {
    const lead = await this.prisma.crmLead.findFirst({ where: { AND: [{ id }, await this.scope(user)] } });
    if (!lead) throw new NotFoundException('Lead not found');
    return lead;
  }
}
