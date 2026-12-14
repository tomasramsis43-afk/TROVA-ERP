import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { PartiesModule } from '../parties/parties.module';
import { PortalController } from './portal.controller';
import { PortalService } from './portal.service';

@Module({
  imports: [PrismaModule, PartiesModule],
  controllers: [PortalController],
  providers: [PortalService],
})
export class PortalModule {}