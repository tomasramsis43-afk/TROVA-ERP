import { Module } from '@nestjs/common';
import { AccountingModule } from '../accounting/accounting.module';
import { CatalogModule } from '../catalog/catalog.module';
import { InventoryModule } from '../inventory/inventory.module';
import { TreasuryModule } from '../treasury/treasury.module';
import { PurchaseOrdersService } from './purchase-orders.service';
import { PurchasesController } from './purchases.controller';
import { PurchasesService } from './purchases.service';

@Module({
  imports: [AccountingModule, CatalogModule, InventoryModule, TreasuryModule],
  controllers: [PurchasesController],
  providers: [PurchasesService, PurchaseOrdersService],
})
export class PurchasesModule {}
