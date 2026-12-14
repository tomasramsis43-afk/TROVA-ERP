import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { ScopeResource } from '../../common/decorators/scope.decorator';
import { parsePage } from '../../common/utils/pagination';
import { AdvancesService } from './advances.service';
import { AttendanceService } from './attendance.service';
import {
  CreateAdvanceDto,
  CreateEmployeeDto,
  DecideLeaveDto,
  EndOfServiceDto,
  EndOfServicePreviewDto,
  PayPayrollDto,
  RecordAttendanceDto,
  RequestLeaveDto,
  RunPayrollDto,
  UpdateEmployeeDto,
} from './dto/hr.dto';
import { EmployeesService } from './employees.service';
import { HrDashboardService } from './hr-dashboard.service';
import { LeaveService } from './leave.service';
import { PayrollService } from './payroll.service';

@ApiTags('hr')
@ApiBearerAuth()
@Controller('hr')
export class HrController {
  constructor(
    private readonly employees: EmployeesService,
    private readonly attendance: AttendanceService,
    private readonly leave: LeaveService,
    private readonly advances: AdvancesService,
    private readonly payroll: PayrollService,
    private readonly dashboard: HrDashboardService,
  ) {}

  // ---- dashboard ----
  @Get('dashboard')
  @RequirePermissions('hr:view')
  hrDashboard(@CurrentUser() u: AuthUser) {
    return this.dashboard.summary(u);
  }

  // ---- employees ----
  @Get('employees')
  @RequirePermissions('hr:view')
  listEmployees(@CurrentUser() u: AuthUser, @Query('page') page?: string, @Query('pageSize') pageSize?: string, @Query('q') q?: string) {
    return this.employees.list(parsePage(page, pageSize), q?.trim() || undefined, u);
  }

  @Get('employees/:id')
  @ScopeResource('Employee')
  @RequirePermissions('hr:view')
  getEmployee(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) {
    return this.employees.get(id, u);
  }

  @Post('employees')
  @RequirePermissions('hr:create')
  createEmployee(@Body() dto: CreateEmployeeDto, @CurrentUser() u: AuthUser) {
    return this.employees.create(dto, u);
  }

  @Patch('employees/:id')
  @RequirePermissions('hr:update')
  updateEmployee(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateEmployeeDto, @CurrentUser() u: AuthUser) {
    return this.employees.update(id, dto, u);
  }

  // ---- attendance ----
  @Post('attendance')
  @RequirePermissions('hr:update')
  record(@Body() dto: RecordAttendanceDto, @CurrentUser() u: AuthUser) {
    return this.attendance.record(dto, u);
  }

  @Get('attendance')
  @RequirePermissions('hr:view')
  month(@Query('period') period: string, @CurrentUser() u: AuthUser, @Query('employeeId') employeeId?: string) {
    return this.attendance.month(employeeId, period, u);
  }

  // ---- leave ----
  @Get('leaves')
  @RequirePermissions('hr:view')
  leaves(@CurrentUser() u: AuthUser, @Query('page') page?: string, @Query('pageSize') pageSize?: string, @Query('employeeId') employeeId?: string, @Query('status') status?: string) {
    return this.leave.list(parsePage(page, pageSize), { employeeId, status }, u);
  }

  @Get('employees/:id/leave-balance')
  @RequirePermissions('hr:view')
  balance(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser, @Query('year') year?: string) {
    return this.leave.balance(id, Number(year) || new Date().getUTCFullYear(), u);
  }

  @Post('leaves')
  @RequirePermissions('hr:create')
  requestLeave(@Body() dto: RequestLeaveDto, @CurrentUser() u: AuthUser) {
    return this.leave.request(dto, u);
  }

  @Post('leaves/:id/decide')
  @RequirePermissions('hr:approve')
  decide(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DecideLeaveDto, @CurrentUser() u: AuthUser) {
    return this.leave.decide(id, dto.approve, u);
  }

  // ---- advances ----
  @Get('advances')
  @RequirePermissions('hr:view')
  listAdvances(@CurrentUser() u: AuthUser, @Query('page') page?: string, @Query('pageSize') pageSize?: string, @Query('employeeId') employeeId?: string, @Query('status') status?: string) {
    return this.advances.list(parsePage(page, pageSize), { employeeId, status }, u);
  }

  @Post('advances')
  @RequirePermissions('hr:approve', 'treasury:create')
  createAdvance(@Body() dto: CreateAdvanceDto, @CurrentUser() u: AuthUser) {
    return this.advances.create(dto, u);
  }

  // ---- payroll ----
  @Get('payroll')
  @RequirePermissions('hr:view')
  runs(@CurrentUser() u: AuthUser) {
    return this.payroll.list(u);
  }

  @Get('payroll/:id')
  @ScopeResource('PayrollRun')
  @RequirePermissions('hr:view')
  run(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) {
    return this.payroll.get(id, u);
  }

  @Post('payroll')
  @RequirePermissions('hr:approve', 'accounting:create')
  runPayroll(@Body() dto: RunPayrollDto, @CurrentUser() u: AuthUser) {
    return this.payroll.run(dto.period, u);
  }

  @Post('payroll/:id/pay')
  @RequirePermissions('hr:approve', 'treasury:create')
  pay(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PayPayrollDto, @CurrentUser() u: AuthUser) {
    return this.payroll.pay(id, dto, u);
  }

  // ---- Egyptian end-of-service ----
  @Post('employees/:id/end-of-service/preview')
  @RequirePermissions('hr:view')
  previewEndOfService(@Param('id', ParseUUIDPipe) id: string, @Body() dto: EndOfServicePreviewDto, @CurrentUser() u: AuthUser) {
    return this.payroll.previewEndOfService(id, dto.terminationDate, u);
  }

  @Post('employees/:id/end-of-service')
  @RequirePermissions('hr:approve', 'accounting:create')
  endOfService(@Param('id', ParseUUIDPipe) id: string, @Body() dto: EndOfServiceDto, @CurrentUser() u: AuthUser) {
    return this.payroll.endOfService(id, dto, u);
  }
}
