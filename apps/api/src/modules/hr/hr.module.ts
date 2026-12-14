import { Module } from '@nestjs/common';
import { AccountingModule } from '../accounting/accounting.module';
import { TreasuryModule } from '../treasury/treasury.module';
import { AdvancesService } from './advances.service';
import { AttendanceService } from './attendance.service';
import { EmployeesService } from './employees.service';
import { HrController } from './hr.controller';
import { HrExtrasController } from './hr-extras.controller';
import { HrDashboardService } from './hr-dashboard.service';
import { HrPunchesService } from './hr-punches.service';
import { HrRecordsService } from './hr-records.service';
import { HrReportsService } from './hr-reports.service';
import { LeaveService } from './leave.service';
import { PayrollService } from './payroll.service';

@Module({
  imports: [AccountingModule, TreasuryModule],
  controllers: [HrController, HrExtrasController],
  providers: [EmployeesService, AttendanceService, LeaveService, AdvancesService, PayrollService, HrDashboardService, HrRecordsService, HrPunchesService, HrReportsService],
})
export class HrModule {}
