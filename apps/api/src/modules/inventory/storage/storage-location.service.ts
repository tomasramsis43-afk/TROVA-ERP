import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PageParams } from '../../../common/utils/pagination';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../audit/audit.service';
import {
  CreateStorageBinDto,
  CreateStorageShelfDto,
  CreateStorageZoneDto,
  StorageQueryDto,
  UpdateStorageBinDto,
  UpdateStorageShelfDto,
  UpdateStorageZoneDto,
} from './dto/storage.dto';

@Injectable()
export class StorageLocationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /* ===================== Zones ===================== */

  async listZones(q: StorageQueryDto) {
    const where: Prisma.StorageZoneWhereInput = {
      ...(q.warehouseId ? { warehouseId: q.warehouseId } : {}),
      ...(q.isActive !== undefined ? { isActive: q.isActive } : {}),
      ...(q.q
        ? {
            OR: [
              { code: { contains: q.q, mode: 'insensitive' } },
              { nameAr: { contains: q.q, mode: 'insensitive' } },
              { nameEn: { contains: q.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.storageZone.findMany({
        where,
        include: { warehouse: { select: { code: true, nameAr: true, nameEn: true } }, _count: { select: { shelves: true } } },
        orderBy: { code: 'asc' },
        skip: q.page ? Number(q.page) : undefined,
        take: q.pageSize ? Number(q.pageSize) : undefined,
      }),
      this.prisma.storageZone.count({ where }),
    ]);
    return { items, total, page: q.page ? Number(q.page) : 1, pageSize: q.pageSize ? Number(q.pageSize) : 50 };
  }

  async createZone(dto: CreateStorageZoneDto, actorId: string) {
    const warehouse = await this.prisma.warehouse.findUnique({ where: { id: dto.warehouseId } });
    if (!warehouse || !warehouse.isActive) throw new BadRequestException('Warehouse not found or inactive');

    if (await this.prisma.storageZone.findUnique({ where: { code: dto.code } })) {
      throw new ConflictException('Zone code already exists');
    }

    const zone = await this.prisma.storageZone.create({ data: dto });
    await this.audit.record({
      userId: actorId,
      action: 'CREATE_STORAGE_ZONE',
      entity: 'StorageZone',
      entityId: zone.id,
      newData: { code: zone.code, warehouseId: zone.warehouseId },
    });
    return zone;
  }

  async updateZone(id: string, dto: UpdateStorageZoneDto, actorId: string) {
    const existing = await this.prisma.storageZone.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Storage zone not found');

    const zone = await this.prisma.storageZone.update({ where: { id }, data: dto });
    await this.audit.record({
      userId: actorId,
      action: 'UPDATE_STORAGE_ZONE',
      entity: 'StorageZone',
      entityId: id,
      oldData: { nameAr: existing.nameAr, nameEn: existing.nameEn, isActive: existing.isActive },
      newData: dto as unknown as Prisma.InputJsonValue,
    });
    return zone;
  }

  async deleteZone(id: string, actorId: string) {
    const existing = await this.prisma.storageZone.findUnique({ where: { id }, include: { shelves: true } });
    if (!existing) throw new NotFoundException('Storage zone not found');

    if (existing.shelves.length > 0) {
      throw new ConflictException('Cannot delete a zone that contains shelves; deactivate it instead');
    }

    await this.prisma.storageZone.delete({ where: { id } });
    await this.audit.record({
      userId: actorId,
      action: 'DELETE_STORAGE_ZONE',
      entity: 'StorageZone',
      entityId: id,
      oldData: { code: existing.code, nameAr: existing.nameAr },
    });
    return { deleted: true };
  }

  /* ===================== Shelves ===================== */

  async listShelves(q: StorageQueryDto) {
    const where: Prisma.StorageShelfWhereInput = {
      ...(q.zoneId ? { zoneId: q.zoneId } : {}),
      ...(q.isActive !== undefined ? { isActive: q.isActive } : {}),
      ...(q.q
        ? {
            OR: [
              { code: { contains: q.q, mode: 'insensitive' } },
              { nameAr: { contains: q.q, mode: 'insensitive' } },
              { nameEn: { contains: q.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.storageShelf.findMany({
        where,
        include: { zone: { select: { code: true, nameAr: true, nameEn: true } }, _count: { select: { bins: true } } },
        orderBy: [{ level: 'asc' }, { code: 'asc' }],
        skip: q.page ? Number(q.page) : undefined,
        take: q.pageSize ? Number(q.pageSize) : undefined,
      }),
      this.prisma.storageShelf.count({ where }),
    ]);
    return { items, total, page: q.page ? Number(q.page) : 1, pageSize: q.pageSize ? Number(q.pageSize) : 50 };
  }

  async createShelf(dto: CreateStorageShelfDto, actorId: string) {
    const zone = await this.prisma.storageZone.findUnique({ where: { id: dto.zoneId } });
    if (!zone || !zone.isActive) throw new BadRequestException('Storage zone not found or inactive');

    if (await this.prisma.storageShelf.findUnique({ where: { code: dto.code } })) {
      throw new ConflictException('Shelf code already exists');
    }

    const shelf = await this.prisma.storageShelf.create({ data: dto });
    await this.audit.record({
      userId: actorId,
      action: 'CREATE_STORAGE_SHELF',
      entity: 'StorageShelf',
      entityId: shelf.id,
      newData: { code: shelf.code, zoneId: shelf.zoneId, level: shelf.level },
    });
    return shelf;
  }

  async updateShelf(id: string, dto: UpdateStorageShelfDto, actorId: string) {
    const existing = await this.prisma.storageShelf.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Storage shelf not found');

    const shelf = await this.prisma.storageShelf.update({ where: { id }, data: dto });
    await this.audit.record({
      userId: actorId,
      action: 'UPDATE_STORAGE_SHELF',
      entity: 'StorageShelf',
      entityId: id,
      oldData: { nameAr: existing.nameAr, nameEn: existing.nameEn, isActive: existing.isActive },
      newData: dto as unknown as Prisma.InputJsonValue,
    });
    return shelf;
  }

  async deleteShelf(id: string, actorId: string) {
    const existing = await this.prisma.storageShelf.findUnique({ where: { id }, include: { bins: true } });
    if (!existing) throw new NotFoundException('Storage shelf not found');

    if (existing.bins.length > 0) {
      throw new ConflictException('Cannot delete a shelf that contains bins; deactivate it instead');
    }

    await this.prisma.storageShelf.delete({ where: { id } });
    await this.audit.record({
      userId: actorId,
      action: 'DELETE_STORAGE_SHELF',
      entity: 'StorageShelf',
      entityId: id,
      oldData: { code: existing.code, nameAr: existing.nameAr },
    });
    return { deleted: true };
  }
  /* ===================== Bins ===================== */

  async listBins(q: StorageQueryDto) {
    const where: Prisma.StorageBinWhereInput = {
      ...(q.shelfId ? { shelfId: q.shelfId } : {}),
      ...(q.isActive !== undefined ? { isActive: q.isActive } : {}),
      ...(q.q
        ? {
            OR: [
              { code: { contains: q.q, mode: 'insensitive' } },
              { nameAr: { contains: q.q, mode: 'insensitive' } },
              { nameEn: { contains: q.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.storageBin.findMany({
        where,
        include: {
          shelf: { select: { code: true, nameAr: true, nameEn: true, zoneId: true } },
          _count: { select: { stocks: true } },
        },
        orderBy: { code: 'asc' },
        skip: q.page ? Number(q.page) : undefined,
        take: q.pageSize ? Number(q.pageSize) : undefined,
      }),
      this.prisma.storageBin.count({ where }),
    ]);
    return { items, total, page: q.page ? Number(q.page) : 1, pageSize: q.pageSize ? Number(q.pageSize) : 50 };
  }

  async createBin(dto: CreateStorageBinDto, actorId: string) {
    const shelf = await this.prisma.storageShelf.findUnique({ where: { id: dto.shelfId } });
    if (!shelf || !shelf.isActive) throw new BadRequestException('Storage shelf not found or inactive');

    if (await this.prisma.storageBin.findUnique({ where: { code: dto.code } })) {
      throw new ConflictException('Bin code already exists');
    }

    const bin = await this.prisma.storageBin.create({
      data: { ...dto, capacityQty: dto.capacityQty ? dto.capacityQty : null },
    });
    await this.audit.record({
      userId: actorId,
      action: 'CREATE_STORAGE_BIN',
      entity: 'StorageBin',
      entityId: bin.id,
      newData: { code: bin.code, shelfId: bin.shelfId, capacityQty: bin.capacityQty },
    });
    return bin;
  }

  async updateBin(id: string, dto: UpdateStorageBinDto, actorId: string) {
    const existing = await this.prisma.storageBin.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Storage bin not found');

    const bin = await this.prisma.storageBin.update({
      where: { id },
      data: { ...dto, capacityQty: dto.capacityQty ?? undefined },
    });
    await this.audit.record({
      userId: actorId,
      action: 'UPDATE_STORAGE_BIN',
      entity: 'StorageBin',
      entityId: id,
      oldData: { nameAr: existing.nameAr, nameEn: existing.nameEn, capacityQty: existing.capacityQty, isActive: existing.isActive },
      newData: dto as unknown as Prisma.InputJsonValue,
    });
    return bin;
  }

  async deleteBin(id: string, actorId: string) {
    const existing = await this.prisma.storageBin.findUnique({ where: { id }, include: { stocks: true } });
    if (!existing) throw new NotFoundException('Storage bin not found');

    const stocked = existing.stocks.some((s) => s.quantity.gt(0));
    if (stocked) {
      throw new ConflictException('Cannot delete a bin that still holds stock; deactivate it instead');
    }

    await this.prisma.storageBin.delete({ where: { id } });
    await this.audit.record({
      userId: actorId,
      action: 'DELETE_STORAGE_BIN',
      entity: 'StorageBin',
      entityId: id,
      oldData: { code: existing.code, nameAr: existing.nameAr },
    });
    return { deleted: true };
  }
}
