import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import {
  CreateCustomerFilterDto, DueChangesQueryDto, RecordStageChangeDto, SaveFilterModelDto, UpdateCustomerFilterDto,
} from './dto/filters.dto';
import { FiltersService } from './filters.service';

@ApiTags('filters')
@ApiBearerAuth()
@Controller('filters')
export class FiltersController {
  constructor(private readonly filters: FiltersService) {}

  @Get('models')
  @RequirePermissions('filters:view')
  models(@Query('all') all?: string) {
    return this.filters.listModels(all === 'true');
  }

  /** Filter models and their change intervals are company settings. */
  @Post('models')
  @RequirePermissions('settings:update')
  createModel(@Body() dto: SaveFilterModelDto, @CurrentUser() u: AuthUser) {
    return this.filters.createModel(dto, u.id);
  }

  @Put('models/:id')
  @RequirePermissions('settings:update')
  updateModel(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SaveFilterModelDto, @CurrentUser() u: AuthUser) {
    return this.filters.updateModel(id, dto, u.id);
  }

  @Get('due')
  @RequirePermissions('filters:view')
  due(@Query() q: DueChangesQueryDto) {
    return this.filters.due(q.until);
  }

  @Get('customers/:customerId')
  @RequirePermissions('filters:view')
  customer(@Param('customerId', ParseUUIDPipe) customerId: string) {
    return this.filters.customerFilters(customerId);
  }

  @Post('units')
  @RequirePermissions('filters:create')
  createUnit(@Body() dto: CreateCustomerFilterDto, @CurrentUser() u: AuthUser) {
    return this.filters.createUnit(dto, u.id);
  }

  @Patch('units/:id')
  @RequirePermissions('filters:update')
  updateUnit(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCustomerFilterDto, @CurrentUser() u: AuthUser) {
    return this.filters.updateUnit(id, dto, u.id);
  }

  @Post('units/:id/changes')
  @RequirePermissions('filters:update')
  recordChange(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RecordStageChangeDto, @CurrentUser() u: AuthUser) {
    return this.filters.recordChange(id, dto, u.id);
  }
}
