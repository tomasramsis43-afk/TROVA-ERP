import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../../common/decorators/auth.decorators';
import { UpsertBudgetDto } from '../dto/budget.dto';
import { BudgetsService } from './budgets.service';

/** Parses an optional integer query value; anything non-numeric is treated as "not provided". */
function optionalInt(value?: string): number | undefined {
  if (value === undefined || value === '') return undefined;
  const n = Number(value);
  return Number.isInteger(n) ? n : undefined;
}

@ApiTags('accounting')
@ApiBearerAuth()
@Controller('accounting/budgets')
export class BudgetsController {
  constructor(private readonly budgets: BudgetsService) {}

  @Get('variance')
  @RequirePermissions('accounting:view')
  variance(@Query('year') year?: string, @Query('month') month?: string) {
    return this.budgets.variance(optionalInt(year) || new Date().getUTCFullYear(), optionalInt(month));
  }

  @Get()
  @RequirePermissions('accounting:view')
  list(@Query('year') year?: string, @Query('month') month?: string) {
    return this.budgets.list(optionalInt(year), optionalInt(month));
  }

  @Post()
  @RequirePermissions('accounting:create')
  upsert(@Body() dto: UpsertBudgetDto) {
    return this.budgets.upsert(dto);
  }
}
