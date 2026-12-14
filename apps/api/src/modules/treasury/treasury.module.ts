import { Module } from '@nestjs/common';
import { AccountingModule } from '../accounting/accounting.module';
import { ApprovalsService } from './approvals.service';
import { CashboxClosingService } from './cashbox-closing.service';
import { ChequesService } from './cheques.service';
import { FinancialAccountsService } from './financial-accounts.service';
import { ReconciliationService } from './reconciliation.service';
import { TreasuryController } from './treasury.controller';
import { VouchersService } from './vouchers.service';

@Module({
  imports: [AccountingModule],
  controllers: [TreasuryController],
  providers: [ApprovalsService, FinancialAccountsService, VouchersService, ChequesService, ReconciliationService, CashboxClosingService],
  exports: [FinancialAccountsService, VouchersService],
})
export class TreasuryModule {}
