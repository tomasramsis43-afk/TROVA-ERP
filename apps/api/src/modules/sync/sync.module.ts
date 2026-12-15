import { Module } from '@nestjs/common';
import { ContractsModule } from '../contracts/contracts.module';
import { FiltersModule } from '../filters/filters.module';
import { InventoryModule } from '../inventory/inventory.module';
import { PartiesModule } from '../parties/parties.module';
import { RepresentativesModule } from '../representatives/representatives.module';
import { RoutesModule } from '../routes/routes.module';
import { VehiclesModule } from '../vehicles/vehicles.module';
import { VisitPlansModule } from '../visit-plans/visit-plans.module';
import { SalesModule } from '../sales/sales.module';
import { TreasuryModule } from '../treasury/treasury.module';
import { RepReportService } from './rep-report.service';
import { SnapshotService } from './snapshot.service';
import { SyncController } from './sync.controller';
import { SyncService } from './sync.service';

@Module({
  imports: [ContractsModule, FiltersModule, InventoryModule, SalesModule, TreasuryModule, PartiesModule, RepresentativesModule, RoutesModule, VehiclesModule, VisitPlansModule],
  controllers: [SyncController],
  providers: [SyncService, SnapshotService, RepReportService],
})
export class SyncModule {}
