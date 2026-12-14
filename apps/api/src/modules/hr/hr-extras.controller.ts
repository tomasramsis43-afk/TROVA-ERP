import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { parsePage } from '../../common/utils/pagination';
import { DecideLeaveDto, HireApplicantDto, ImportPunchesDto, ProcessPunchesDto } from './dto/hr.dto';
import { HrPunchesService } from './hr-punches.service';
import { HrRecordsService } from './hr-records.service';
import { HrReportsService } from './hr-reports.service';

@ApiTags('hr')
@ApiBearerAuth()
@Controller('hr')
export class HrExtrasController {
  constructor(
    private readonly records: HrRecordsService,
    private readonly punches: HrPunchesService,
    private readonly reports: HrReportsService,
  ) {}

  @Get('records/:resource')
  @RequirePermissions('hr:view')
  listRecords(@Param('resource') resource: string, @Query() query: Record<string, string | undefined>) {
    return this.records.list(resource, parsePage(query.page, query.pageSize), query);
  }

  @Post('records/:resource')
  @RequirePermissions('hr:create')
  createRecord(@Param('resource') resource: string, @Body() body: Record<string, unknown>, @CurrentUser() u: AuthUser) {
    return this.records.create(resource, body, u);
  }

  @Patch('records/:resource/:id')
  @RequirePermissions('hr:update')
  updateRecord(@Param('resource') resource: string, @Param('id', ParseUUIDPipe) id: string, @Body() body: Record<string, unknown>, @CurrentUser() u: AuthUser) {
    return this.records.update(resource, id, body, u);
  }

  @Delete('records/:resource/:id')
  @RequirePermissions('hr:update')
  removeRecord(@Param('resource') resource: string, @Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) {
    return this.records.remove(resource, id, u);
  }

  @Post('promotions/:id/decide')
  @RequirePermissions('hr:approve')
  decidePromotion(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DecideLeaveDto, @CurrentUser() u: AuthUser) {
    return this.records.decidePromotion(id, dto.approve, u);
  }

  @Post('applicants/:id/hire')
  @RequirePermissions('hr:create', 'hr:update')
  hireApplicant(@Param('id', ParseUUIDPipe) id: string, @Body() dto: HireApplicantDto, @CurrentUser() u: AuthUser) {
    return this.records.hireApplicant(id, dto, u);
  }

  @Get('punches')
  @RequirePermissions('hr:view')
  listPunches(@Query() query: Record<string, string | undefined>) {
    return this.punches.list(parsePage(query.page, query.pageSize, 50, 200), query);
  }

  @Post('punches/import')
  @RequirePermissions('hr:update')
  importPunches(@Body() dto: ImportPunchesDto, @CurrentUser() u: AuthUser) {
    return this.punches.importRows(dto.rows, dto.deviceName, u);
  }

  @Post('punches/process')
  @RequirePermissions('hr:update')
  processPunches(@Body() dto: ProcessPunchesDto, @CurrentUser() u: AuthUser) {
    return this.punches.process(dto.from, dto.to, dto.markAbsent === true, u);
  }

  @Get('attendance-report')
  @RequirePermissions('hr:view')
  attendanceReport(@Query('period') period: string, @CurrentUser() u: AuthUser) {
    return this.reports.attendanceMonth(period, u);
  }

  @Get('leave-balances')
  @RequirePermissions('hr:view')
  leaveBalances(@CurrentUser() u: AuthUser, @Query('year') year?: string) {
    return this.reports.leaveBalances(Number(year) || new Date().getUTCFullYear(), u);
  }
}
