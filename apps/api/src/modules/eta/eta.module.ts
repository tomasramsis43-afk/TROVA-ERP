import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module';
import { PrismaModule } from '../../database/prisma.module';
import { EtaController } from './eta.controller';
import { EtaService } from './eta.service';

@Module({
  imports: [PrismaModule, AdminModule],
  controllers: [EtaController],
  providers: [EtaService],
  exports: [EtaService],
})
export class EtaModule {}