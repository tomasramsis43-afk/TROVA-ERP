'use client';

import { useState } from 'react';
import { useApp } from '@/components/Providers';
import { PageHeader, Tabs } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { AccountsTab } from './_tabs/AccountsTab';
import { VouchersTab } from './_tabs/VouchersTab';
import { ApprovalsTab } from './_tabs/ApprovalsTab';
import { ChequesTab } from './_tabs/ChequesTab';
import { ReconTab } from './_tabs/ReconTab';

export default function TreasuryPage() {
  const { tr, lang } = useApp();
  const [tab, setTab] = useState<'accounts' | 'vouchers' | 'approvals' | 'cheques' | 'recon'>('accounts');
  const pending = useApi<{ total: number }>('treasury/approvals?status=PENDING&pageSize=1');
  const pendingCount = pending.data?.total ?? 0;
  return (
    <>
      <PageHeader title={tr('الخزينة والبنوك', 'Treasury & banks')} sub={tr('السندات والشيكات والتسوية البنكية', 'Vouchers, cheques and bank reconciliation')}>
      </PageHeader>
      <div style={{ marginBottom: 16 }}>
        <Tabs value={tab} onChange={setTab} tabs={[
          { id: 'accounts', label: tr('الخزائن والبنوك', 'Cash & banks') },
          { id: 'vouchers', label: tr('السندات', 'Vouchers') },
          { id: 'approvals', label: tr('الموافقات', 'Approvals'), badge: pendingCount > 0 ? pendingCount : undefined },
          { id: 'cheques', label: tr('الشيكات', 'Cheques') },
          { id: 'recon', label: tr('التسوية البنكية', 'Reconciliation') },
        ]} />
      </div>
      {tab === 'accounts' ? <AccountsTab /> : null}
      {tab === 'vouchers' ? <VouchersTab /> : null}
      {tab === 'approvals' ? <ApprovalsTab onChanged={pending.reload} /> : null}
      {tab === 'cheques' ? <ChequesTab /> : null}
      {tab === 'recon' ? <ReconTab /> : null}
    </>
  );
}
