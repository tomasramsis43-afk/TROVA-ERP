import { Module } from '@nestjs/common';
import { AuditModule } from '../../audit/audit.module';
import { StorageLocationController } from './storage-location.controller';
import { StorageLocationService } from './storage-location.service';

@Module({
  imports: [AuditModule],
  controllers: [StorageLocationController],
  providers: [StorageLocationService],
  exports: [StorageLocationService],
})
export class StorageModule {}