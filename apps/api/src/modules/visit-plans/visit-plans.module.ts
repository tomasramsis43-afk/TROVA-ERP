import { Module } from '@nestjs/common';
import { VisitPlansController } from './visit-plans.controller';
import { VisitPlansService } from './visit-plans.service';
import { VisitReportService } from './visit-report.service';

@Module({
  controllers: [VisitPlansController],
  providers: [VisitPlansService, VisitReportService],
  exports: [VisitPlansService],
})
export class VisitPlansModule {}
