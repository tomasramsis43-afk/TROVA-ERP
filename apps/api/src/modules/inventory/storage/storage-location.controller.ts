import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, RequirePermissions } from '../../../common/decorators/auth.decorators';
import { StorageLocationService } from './storage-location.service';
import {
  CreateStorageBinDto,
  CreateStorageShelfDto,
  CreateStorageZoneDto,
  StorageQueryDto,
  UpdateStorageBinDto,
  UpdateStorageShelfDto,
  UpdateStorageZoneDto,
} from './dto/storage.dto';

@ApiTags('inventory-storage')
@ApiBearerAuth()
@Controller('inventory/storage')
export class StorageLocationController {
  constructor(private readonly storage: StorageLocationService) {}

  /* ===================== Zones ===================== */

  @Get('zones')
  @RequirePermissions('inventory:view')
  listZones(@Query() q: StorageQueryDto) {
    return this.storage.listZones(q);
  }

  @Post('zones')
  @RequirePermissions('inventory:create')
  createZone(@Body() dto: CreateStorageZoneDto, @CurrentUser() u: AuthUser) {
    return this.storage.createZone(dto, u.id);
  }

  @Patch('zones/:id')
  @RequirePermissions('inventory:update')
  updateZone(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStorageZoneDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.storage.updateZone(id, dto, u.id);
  }

  @Delete('zones/:id')
  @RequirePermissions('inventory:delete')
  deleteZone(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) {
    return this.storage.deleteZone(id, u.id);
  }

  /* ===================== Shelves ===================== */

  @Get('shelves')
  @RequirePermissions('inventory:view')
  listShelves(@Query() q: StorageQueryDto) {
    return this.storage.listShelves(q);
  }

  @Post('shelves')
  @RequirePermissions('inventory:create')
  createShelf(@Body() dto: CreateStorageShelfDto, @CurrentUser() u: AuthUser) {
    return this.storage.createShelf(dto, u.id);
  }

  @Patch('shelves/:id')
  @RequirePermissions('inventory:update')
  updateShelf(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStorageShelfDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.storage.updateShelf(id, dto, u.id);
  }

  @Delete('shelves/:id')
  @RequirePermissions('inventory:delete')
  deleteShelf(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) {
    return this.storage.deleteShelf(id, u.id);
  }

  /* ===================== Bins ===================== */

  @Get('bins')
  @RequirePermissions('inventory:view')
  listBins(@Query() q: StorageQueryDto) {
    return this.storage.listBins(q);
  }

  @Post('bins')
  @RequirePermissions('inventory:create')
  createBin(@Body() dto: CreateStorageBinDto, @CurrentUser() u: AuthUser) {
    return this.storage.createBin(dto, u.id);
  }

  @Patch('bins/:id')
  @RequirePermissions('inventory:update')
  updateBin(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStorageBinDto,
    @CurrentUser() u: AuthUser,
  ) {
    return this.storage.updateBin(id, dto, u.id);
  }

  @Delete('bins/:id')
  @RequirePermissions('inventory:delete')
  deleteBin(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) {
    return this.storage.deleteBin(id, u.id);
  }
}