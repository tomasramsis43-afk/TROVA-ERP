import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, branchScope, CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { ScopeResource } from '../../common/decorators/scope.decorator';
import { parsePage } from '../../common/utils/pagination';
import { ApprovalPolicyService } from '../accounting/approvals/approval-policy.service';
import { voucherNeedsApproval } from '../accounting/approvals/approval-policy';
import { ApprovalsService } from './approvals.service';
import { assertCanPostToBanks } from './bank-posting';
import { CashboxClosingService } from './cashbox-closing.service';
import { ChequesService } from './cheques.service';
import {
  BounceChequeDto,
  CancelVoucherDto,
  CloseCashboxDto,
  CreateFinancialAccountDto,
  CreateVoucherDto,
  RejectApprovalDto,
  UpdateApprovalPolicyDto,
  IncomingChequeDto,
  OutgoingChequeDto,
  ReconcileDto,
  ReopenCashboxClosingDto,
  SettleChequeDto,
  UpdateFinancialAccountDto,
} from './dto/treasury.dto';
import { FinancialAccountsService } from './financial-accounts.service';
import { ReconciliationService } from './reconciliation.service';
import { VouchersService } from './vouchers.service';

@ApiTags('treasury')
@ApiBearerAuth()
@Controller()
export class TreasuryController {
  constructor(
    private readonly accounts: FinancialAccountsService,
    private readonly vouchers: VouchersService,
    private readonly cheques: ChequesService,
    private readonly recon: ReconciliationService,
    private readonly closings: CashboxClosingService,
    private readonly approvals: ApprovalsService,
    private readonly policy: ApprovalPolicyService,
  ) {}

  // ---- cash boxes and bank accounts ------------------------------------

  @Get('financial-accounts')
  @RequirePermissions('treasury:view')
  listAccounts(@CurrentUser() u: AuthUser) {
    return this.accounts.list(u);
  }

  @Get('financial-accounts/:id')
  @ScopeResource('FinancialAccount')
  @RequirePermissions('treasury:view')
  getAccount(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) {
    return this.accounts.get(id, u);
  }

  @Get('financial-accounts/:id/statement')
  @RequirePermissions('treasury:view')
  accountStatement(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser, @Query('from') from?: string, @Query('to') to?: string) {
    return this.accounts.statement(id, { from, to }, u);
  }

  @Post('financial-accounts')
  @RequirePermissions('treasury:create', 'treasury:post')
  createAccount(@Body() dto: CreateFinancialAccountDto, @CurrentUser() u: AuthUser) {
    return this.accounts.create(dto, u);
  }

  @Patch('financial-accounts/:id')
  @RequirePermissions('treasury:update')
  updateAccount(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateFinancialAccountDto, @CurrentUser() u: AuthUser) {
    return this.accounts.update(id, dto, u);
  }

  /** Deletes a settled account with no movements; otherwise deactivates it. */
  @Delete('financial-accounts/:id')
  @RequirePermissions('treasury:delete')
  removeAccount(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) {
    return this.accounts.remove(id, u);
  }

  // ---- vouchers --------------------------------------------------------

  @Get('treasury/vouchers')
  @RequirePermissions('treasury:view')
  listVouchers(
    @CurrentUser() user: AuthUser,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('type') type?: string,
    @Query('financialAccountId') financialAccountId?: string,
    @Query('partyId') partyId?: string,
    @Query('representativeId') representativeId?: string,
    @Query('status') status?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.vouchers.list(parsePage(page, pageSize), { type, financialAccountId, partyId, representativeId, status, from, to }, user);
  }

  @Get('treasury/vouchers/:id')
  @ScopeResource('Voucher')
  @RequirePermissions('treasury:view')
  getVoucher(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.vouchers.get(id, user);
  }

  @Post('treasury/vouchers')
  @RequirePermissions('treasury:create', 'treasury:post')
  async createVoucher(@Body() dto: CreateVoucherDto, @CurrentUser() u: AuthUser) {
    assertCanPostToBanks(await this.accounts.kindsOf([dto.financialAccountId, dto.toFinancialAccountId], u), u.permissions);
    // Maker-checker: a payment or transfer at or above the threshold is held until a different approver releases it.
    if (voucherNeedsApproval(dto.type, dto.amount, await this.policy.voucherThreshold())) {
      return { pendingApproval: true, request: await this.approvals.submitVoucher(dto, u) };
    }
    return this.vouchers.create(dto, u);
  }

  @Post('treasury/vouchers/:id/cancel')
  @RequirePermissions('treasury:cancel', 'treasury:reverse')
  cancelVoucher(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelVoucherDto, @CurrentUser() u: AuthUser) {
    return this.vouchers.cancel(id, dto.reason, u);
  }

  // ---- approvals (maker-checker) ---------------------------------------

  @Get('treasury/approval-policy')
  @RequirePermissions('treasury:view')
  approvalPolicy() {
    return this.policy.get();
  }

  @Put('treasury/approval-policy')
  @RequirePermissions('settings:update', 'treasury:approve')
  updateApprovalPolicy(@Body() dto: UpdateApprovalPolicyDto, @CurrentUser() u: AuthUser) {
    return this.policy.update(dto, u.id);
  }

  @Get('treasury/approvals')
  @RequirePermissions('treasury:view')
  listApprovals(@CurrentUser() u: AuthUser, @Query('status') status?: string, @Query('page') page?: string, @Query('pageSize') pageSize?: string) {
    return this.approvals.list(parsePage(page, pageSize), { status }, u);
  }

  @Post('treasury/approvals/:id/approve')
  @RequirePermissions('treasury:approve')
  approveRequest(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) {
    return this.approvals.approve(id, u);
  }

  @Post('treasury/approvals/:id/reject')
  @RequirePermissions('treasury:approve')
  rejectRequest(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RejectApprovalDto, @CurrentUser() u: AuthUser) {
    return this.approvals.reject(id, dto.reason, u);
  }

  // ---- cheques ---------------------------------------------------------

  @Get('treasury/cheques')
  @RequirePermissions('treasury:view')
  listCheques(
    @CurrentUser() u: AuthUser,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('direction') direction?: 'INCOMING' | 'OUTGOING',
    @Query('status') status?: string,
    @Query('partyId') partyId?: string,
    @Query('dueFrom') dueFrom?: string,
    @Query('dueTo') dueTo?: string,
  ) {
    return this.cheques.list(parsePage(page, pageSize), { direction, status, partyId, dueFrom, dueTo }, branchScope(u));
  }

  @Post('treasury/cheques/incoming')
  @RequirePermissions('treasury:create')
  receiveCheque(@Body() dto: IncomingChequeDto, @CurrentUser() u: AuthUser) {
    return this.cheques.receive(dto, u.id, branchScope(u));
  }

  @Post('treasury/cheques/outgoing')
  @RequirePermissions('treasury:create')
  issueCheque(@Body() dto: OutgoingChequeDto, @CurrentUser() u: AuthUser) {
    return this.cheques.issue(dto, u.id, branchScope(u));
  }

  // A settlement clears an outgoing cheque or deposits an incoming one; both workflow rights are required.
  @Post('treasury/cheques/:id/settle')
  @RequirePermissions('treasury:update', 'cheques:deposit', 'cheques:clear')
  settleCheque(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SettleChequeDto, @CurrentUser() u: AuthUser) {
    return this.cheques.settle(id, dto, u.id, branchScope(u));
  }

  @Post('treasury/cheques/:id/bounce')
  @RequirePermissions('treasury:update', 'cheques:bounce')
  bounceCheque(@Param('id', ParseUUIDPipe) id: string, @Body() dto: BounceChequeDto, @CurrentUser() u: AuthUser) {
    return this.cheques.bounce(id, dto, u.id, branchScope(u));
  }

  // ---- bank reconciliation --------------------------------------------

  @Get('banks/:id/unreconciled')
  @RequirePermissions('banks:view')
  unreconciled(@Param('id', ParseUUIDPipe) id: string, @Query('page') page?: string, @Query('pageSize') pageSize?: string) {
    return this.recon.unreconciled(id, parsePage(page, pageSize, 100, 500));
  }

  @Get('banks/:id/reconciliations')
  @RequirePermissions('banks:view')
  reconciliations(@Param('id', ParseUUIDPipe) id: string) {
    return this.recon.history(id);
  }

  @Post('banks/:id/reconcile')
  @RequirePermissions('banks:update', 'banks:reconcile')
  reconcile(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReconcileDto, @CurrentUser() u: AuthUser) {
    return this.recon.reconcile(id, dto, u.id);
  }

  // ---- cash box day closing -------------------------------------------

  @Get('treasury/cashbox-closings/preview')
  @RequirePermissions('treasury:view', 'treasury:review')
  previewClosing(@Query('financialAccountId', ParseUUIDPipe) financialAccountId: string, @Query('date') date: string) {
    return this.closings.preview(financialAccountId, date);
  }

  @Get('treasury/cashbox-closings')
  @RequirePermissions('treasury:view')
  listClosings(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('financialAccountId') financialAccountId?: string,
    @Query('status') status?: string,
  ) {
    return this.closings.list(parsePage(page, pageSize), { financialAccountId, status });
  }

  @Post('treasury/cashbox-closings')
  @RequirePermissions('treasury:approve', 'treasury:post')
  closeDay(@Body() dto: CloseCashboxDto, @CurrentUser() u: AuthUser) {
    return this.closings.close(dto, u.id);
  }

  @Post('treasury/cashbox-closings/:id/reopen')
  @RequirePermissions('treasury:cancel', 'treasury:reverse')
  reopenDay(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReopenCashboxClosingDto, @CurrentUser() u: AuthUser) {
    return this.closings.reopen(id, dto.reason, u.id);
  }
}
