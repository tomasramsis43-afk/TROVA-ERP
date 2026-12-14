import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

/** Only these string fields are ever read from a request body (no mass assignment). */
function pick(body: unknown): { name?: string; slug?: string; plan?: string; status?: string } {
  if (!body || typeof body !== 'object') throw new BadRequestException('Invalid body');
  const b = body as Record<string, unknown>;
  const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim().length > 0 && v.length <= max ? v.trim() : undefined);
  return { name: str(b.name, 120), slug: str(b.slug, 41), plan: str(b.plan, 30), status: str(b.status, 30) };
}

@Injectable()
export class OrganizationsService {
  constructor(private readonly prisma: PrismaService) {}

  list() { return this.prisma.organization.findMany({ orderBy: { createdAt: 'asc' } }); }
  get(id: string) { return this.prisma.organization.findUnique({ where: { id } }); }
  create(body: unknown) {
    const data = pick(body);
    if (!data.name || !data.slug || !/^[a-z0-9][a-z0-9-]{1,40}$/.test(data.slug)) {
      throw new BadRequestException('name and a lowercase slug (letters, digits, dashes) are required');
    }
    return this.prisma.organization.create({ data: { name: data.name, slug: data.slug, plan: data.plan ?? 'FREE' } });
  }
  update(id: string, body: unknown) {
    const data = pick(body);
    const patch = {
      ...(data.name ? { name: data.name } : {}),
      ...(data.plan ? { plan: data.plan } : {}),
      ...(data.status ? { status: data.status } : {}),
    };
    if (Object.keys(patch).length === 0) throw new BadRequestException('Nothing to update (name, plan or status)');
    return this.prisma.organization.update({ where: { id }, data: patch });
  }
  async remove(id: string) {
    const org = await this.prisma.organization.findUnique({ where: { id } });
    if (!org) throw new NotFoundException('Organization not found');
    await this.prisma.organization.delete({ where: { id } });
    return { deleted: true };
  }
}