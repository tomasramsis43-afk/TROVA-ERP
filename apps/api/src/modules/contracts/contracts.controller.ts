import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { parsePage } from '../../common/utils/pagination';
import { ContractsService } from './contracts.service';
import {
  AdjustInstallmentDto, CollectInstallmentDto, ContractDefaultDto, CompleteVisitDto, ContractListQueryDto, CreateContractDto, DueQueryDto, RespreadDto,
  TerminateContractDto, TerminationOptionsDto,
} from './dto/contracts.dto';

@ApiTags('contracts')
@ApiBearerAuth()
@Controller('contracts')
export class ContractsController {
  constructor(private readonly contracts: ContractsService) {}

  @Get()
  @RequirePermissions('contracts:view')
  list(@Query() q: ContractListQueryDto, @CurrentUser() u: AuthUser) {
    return this.contracts.list(parsePage(q.page, q.pageSize), q, u);
  }

  @Get('installments/due')
  @RequirePermissions('contracts:view')
  dueInstallments(@Query() q: DueQueryDto, @CurrentUser() u: AuthUser) {
    return this.contracts.dueInstallments(q.until, u);
  }

  @Get('visits/due')
  @RequirePermissions('contracts:view')
  dueVisits(@Query() q: DueQueryDto, @CurrentUser() u: AuthUser) {
    return this.contracts.dueVisits(q.until, u);
  }

  @Get(':id')
  @RequirePermissions('contracts:view')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) {
    return this.contracts.get(id, u);
  }

  /** Signs and activates a contract: a device sale posts a credit invoice, a maintenance contract posts deferred revenue. */
  @Post()
  @RequirePermissions('contracts:create')
  create(@Body() dto: CreateContractDto, @CurrentUser() u: AuthUser) {
    return this.contracts.create(dto, u);
  }

  @Post(':id/collect')
  @RequirePermissions('contracts:collect')
  collect(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CollectInstallmentDto, @CurrentUser() u: AuthUser) {
    return this.contracts.collect(id, dto, u);
  }

  @Patch('installments/:id')
  @RequirePermissions('contracts:adjust')
  adjust(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AdjustInstallmentDto, @CurrentUser() u: AuthUser) {
    return this.contracts.adjustInstallment(id, dto, u);
  }

  @Post(':id/respread')
  @RequirePermissions('contracts:adjust')
  respread(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RespreadDto, @CurrentUser() u: AuthUser) {
    return this.contracts.respread(id, dto, u);
  }

  /** Marks a contract as defaulted, or back to active; collections continue either way. */
  @Post(':id/default')
  @RequirePermissions('contracts:terminate')
  setDefaulted(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ContractDefaultDto, @CurrentUser() u: AuthUser) {
    return this.contracts.setDefaulted(id, dto, u);
  }

  @Post('visits/:id/complete')
  @RequirePermissions('contracts:update')
  completeVisit(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CompleteVisitDto, @CurrentUser() u: AuthUser) {
    return this.contracts.completeVisit(id, dto, u);
  }

  /** The numbers of an early termination for the chosen options, or for the usual ones when none are given. */
  @Post(':id/terminate/preview')
  @RequirePermissions('contracts:terminate')
  terminationPreview(@Param('id', ParseUUIDPipe) id: string, @Body() dto: TerminationOptionsDto) {
    return this.contracts.terminationPreview(id, dto);
  }

  @Post(':id/terminate')
  @RequirePermissions('contracts:terminate')
  terminate(@Param('id', ParseUUIDPipe) id: string, @Body() dto: TerminateContractDto, @CurrentUser() u: AuthUser) {
    return this.contracts.terminate(id, dto, u);
  }
}
