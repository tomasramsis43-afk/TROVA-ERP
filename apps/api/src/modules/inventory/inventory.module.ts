import { Module } from '@nestjs/common';
import { AccountingModule } from '../accounting/accounting.module';
import { CatalogModule } from '../catalog/catalog.module';
import { GoodsDocumentsController } from './goods-documents.controller';
import { GoodsDocumentsService } from './goods-documents.service';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';
import { StockCountsService } from './stock-counts.service';
import { StockService } from './stock.service';
import { StorageModule } from './storage/storage.module';

@Module({
  imports: [AccountingModule, CatalogModule, StorageModule],
  controllers: [InventoryController, GoodsDocumentsController],
  providers: [InventoryService, StockService, StockCountsService, GoodsDocumentsService],
  // Sales, purchases and representatives move stock exclusively through StockService.
  exports: [StockService, StockCountsService, InventoryService],
})
export class InventoryModule {}
