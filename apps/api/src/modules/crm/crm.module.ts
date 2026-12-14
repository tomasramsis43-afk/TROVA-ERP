import { Module } from '@nestjs/common';
import { ActivitiesService } from './activities.service';
import { CrmAccessService } from './crm-access.service';
import { CrmController } from './crm.controller';
import { LeadsService } from './leads.service';
import { OverviewService } from './overview.service';
import { TicketsService } from './tickets.service';

@Module({
  controllers: [CrmController],
  providers: [CrmAccessService, TicketsService, LeadsService, ActivitiesService, OverviewService],
})
export class CrmModule {}
