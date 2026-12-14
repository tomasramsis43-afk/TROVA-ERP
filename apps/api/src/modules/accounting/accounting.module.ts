import { Module } from '@nestjs/common';
import { FixedAssetsController } from './assets/fixed-assets.controller';
import { FixedAssetsService } from './assets/fixed-assets.service';
import { BudgetsController } from './budgets/budgets.controller';
import { BudgetsService } from './budgets/budgets.service';
import { AccountsController } from './accounts/accounts.controller';
import { AccountsService } from './accounts/accounts.service';
import { SystemAccountsService } from './accounts/system-accounts.service';
import { JournalController } from './journal/journal.controller';
import { JournalPostingService } from './journal/journal-posting.service';
import { JournalService } from './journal/journal.service';
import { CurrencyReportsController } from './reports/currency-reports.controller';
import { CurrencyReportsService } from './reports/currency-reports.service';
import { LedgerReportsController } from './reports/ledger-reports.controller';
import { LedgerReportsService } from './reports/ledger-reports.service';
import { OpeningBalancesController } from './opening-balances/opening-balances.controller';
import { OpeningBalancesService } from './opening-balances/opening-balances.service';
import { RecurringJournalsController } from './recurring/recurring-journals.controller';
import { RecurringJournalsService } from './recurring/recurring-journals.service';
import { YearEndController } from './year-end/year-end.controller';
import { YearEndService } from './year-end/year-end.service';

import { ApprovalPolicyService } from './approvals/approval-policy.service';

@Module({
  controllers: [AccountsController, JournalController, LedgerReportsController, CurrencyReportsController, FixedAssetsController, BudgetsController, OpeningBalancesController, RecurringJournalsController, YearEndController],
  providers: [ApprovalPolicyService, AccountsService, JournalService, JournalPostingService, LedgerReportsService, CurrencyReportsService, SystemAccountsService, FixedAssetsService, BudgetsService, OpeningBalancesService, RecurringJournalsService, YearEndService],
  // Other domain modules (sales, purchases, treasury...) import this module and post via JournalPostingService.
  exports: [ApprovalPolicyService, JournalPostingService, SystemAccountsService, LedgerReportsService, CurrencyReportsService],
})
export class AccountingModule {}
