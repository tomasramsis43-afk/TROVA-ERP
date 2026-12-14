import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { SalesModule } from '../sales/sales.module';
import { EcommerceController } from './ecommerce.controller';
import { EcommerceService } from './ecommerce.service';

@Module({
  imports: [PrismaModule, SalesModule],
  controllers: [EcommerceController],
  providers: [EcommerceService],
})
export class EcommerceModule {}