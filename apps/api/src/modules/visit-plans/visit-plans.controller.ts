import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { CreateVisitPlanDto, SaveVisitPlanItemsDto, VisitPlanQueryDto } from './dto/visit-plans.dto';
import { VisitPlansService } from './visit-plans.service';

@ApiTags('visit-plans')
@ApiBearerAuth()
@Controller('visit-plans')
export class VisitPlansController {
  constructor(private readonly plans: VisitPlansService) {}

  @Get()
  @RequirePermissions('visit_plans:view')
  list(@Query() q: VisitPlanQueryDto, @CurrentUser() u: AuthUser) {
    return this.plans.list(q, u);
  }

  // Static path declared before `:id`.
  @Get('representatives')
  @RequirePermissions('visit_plans:create')
  representatives() {
    return this.plans.representatives();
  }

  @Get(':id')
  @RequirePermissions('visit_plans:view')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) {
    return this.plans.get(id, u);
  }

  @Post()
  @RequirePermissions('visit_plans:create')
  create(@Body() dto: CreateVisitPlanDto, @CurrentUser() u: AuthUser) {
    return this.plans.create(dto, u);
  }

  @Put(':id')
  @RequirePermissions('visit_plans:update')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SaveVisitPlanItemsDto, @CurrentUser() u: AuthUser) {
    return this.plans.update(id, dto, u);
  }

  @Post(':id/send')
  @RequirePermissions('visit_plans:update')
  send(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) {
    return this.plans.send(id, u);
  }

  @Post(':id/cancel')
  @RequirePermissions('visit_plans:cancel')
  cancel(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) {
    return this.plans.cancel(id, u);
  }
}
