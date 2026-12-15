import { Module } from '@nestjs/common';
import { TreasuryModule } from '../treasury/treasury.module';
import { AnomaliesController } from './anomalies.controller';
import { AnomaliesService } from './anomalies.service';
import { AnomalyAlertsService } from './anomaly-alerts.service';

@Module({
  imports: [TreasuryModule],
  controllers: [AnomaliesController],
  providers: [AnomaliesService, AnomalyAlertsService],
  exports: [AnomaliesService],
})
export class AnomaliesModule {}
