import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../../common/decorators/auth.decorators';
import { CurrencyReportsService } from './currency-reports.service';

@ApiTags('accounting')
@ApiBearerAuth()
@Controller('accounting/reports')
export class CurrencyReportsController {
  constructor(private readonly reports: CurrencyReportsService) {}

  @Get('multi-currency')
  @RequirePermissions('accounting:view')
  multiCurrency(@Query('currency') currency?: string) {
    return this.reports.multiCurrency(currency);
  }
}
