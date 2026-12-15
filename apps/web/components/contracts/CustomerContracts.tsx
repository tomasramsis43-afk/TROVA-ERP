'use client';

import React, { useState } from 'react';
import { useApp } from '@/components/Providers';
import { Button } from '@/components/ui';
import { can, useMe } from '@/lib/hooks';
import { ContractDetailModal } from './ContractDetailModal';
import { ContractsList } from './ContractsList';
import { NewContractModal } from './NewContractModal';

/** The customer file's contracts tab: their contracts and a shortcut to start one for them. */
export function CustomerContracts({ customer }: { customer: { id: string; code: string; nameAr: string; nameEn?: string | null; phone?: string | null } }) {
  const { tr } = useApp();
  const me = useMe();
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  return (
    <>
      {can(me, 'contracts:create') ? (
        <div className="filters-head">
          <Button icon="plus" onClick={() => setCreating(true)}>{tr('عقد جديد للعميل', 'New contract for this customer')}</Button>
        </div>
      ) : null}
      <ContractsList customerId={customer.id} reloadKey={reloadKey} />
      {creating ? (
        <NewContractModal
          customer={customer}
          onClose={() => setCreating(false)}
          onCreated={(c) => { setCreating(false); setReloadKey((k) => k + 1); setOpenId(c.id); }}
        />
      ) : null}
      {openId ? <ContractDetailModal id={openId} onClose={() => setOpenId(null)} onChanged={() => setReloadKey((k) => k + 1)} /> : null}
    </>
  );
}
