import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, RequirePermissions } from '../../../common/decorators/auth.decorators';
import { CreateFixedAssetDto, DepreciateAssetDto, DisposeAssetDto } from '../dto/asset.dto';
import { FixedAssetsService } from './fixed-assets.service';

@ApiTags('accounting')
@ApiBearerAuth()
@Controller('accounting/assets')
export class FixedAssetsController {
  constructor(private readonly assets: FixedAssetsService) {}

  @Get()
  @RequirePermissions('accounting:view')
  list() {
    return this.assets.list();
  }

  @Get(':id')
  @RequirePermissions('accounting:view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.assets.get(id);
  }

  @Post()
  @RequirePermissions('accounting:create')
  create(@Body() dto: CreateFixedAssetDto, @CurrentUser() u: AuthUser) {
    return this.assets.create(dto, u.id);
  }

  @Post(':id/depreciate')
  @RequirePermissions('accounting:approve')
  depreciate(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DepreciateAssetDto, @CurrentUser() u: AuthUser) {
    return this.assets.depreciate(id, dto, u.id);
  }

  @Patch(':id/dispose')
  @RequirePermissions('accounting:approve')
  dispose(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DisposeAssetDto, @CurrentUser() u: AuthUser) {
    return this.assets.dispose(id, dto, u.id);
  }
}
