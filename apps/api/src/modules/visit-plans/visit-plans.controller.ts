import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { RateLimit } from '../../common/rate-limit/rate-limit.decorators';
import { Lang } from '../reports/export-tables';
import { renderPdf, renderXlsx } from '../reports/exporters';
import { CreateVisitPlanDto, CustomerVisitReportQueryDto, SaveVisitPlanItemsDto, VisitPlanQueryDto } from './dto/visit-plans.dto';
import { VisitReportService } from './visit-report.service';
import { VisitPlansService } from './visit-plans.service';

@ApiTags('visit-plans')
@ApiBearerAuth()
@Controller('visit-plans')
export class VisitPlansController {
  constructor(
    private readonly plans: VisitPlansService,
    private readonly reports: VisitReportService,
  ) {}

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

  /** Every logged visit and sent plan stop of one customer in a period, with a summary. */
  @Get('customer/:customerId/report')
  @RequirePermissions('routes:view')
  customerReport(@Param('customerId', ParseUUIDPipe) customerId: string, @Query() q: CustomerVisitReportQueryDto, @CurrentUser() u: AuthUser) {
    return this.reports.customerReport(customerId, u, q);
  }

  @RateLimit('export', 'export')
  @Get('customer/:customerId/report/export')
  @RequirePermissions('routes:view')
  async customerReportExport(@Param('customerId', ParseUUIDPipe) customerId: string, @Query() q: CustomerVisitReportQueryDto, @CurrentUser() u: AuthUser) {
    const format = q.format ?? 'xlsx';
    const lang = (q.lang ?? 'ar') as Lang;
    if (format !== 'xlsx' && format !== 'pdf') throw new BadRequestException('format must be xlsx or pdf');
    const table = await this.reports.customerTable(customerId, u, q, lang);
    const buffer = format === 'xlsx' ? await renderXlsx(table, lang) : await renderPdf(table, lang);
    return new StreamableFile(buffer, {
      type: format === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/pdf',
      disposition: `attachment; filename="customer-visits.${format}"`,
    });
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
