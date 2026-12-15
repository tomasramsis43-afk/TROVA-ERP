'use client';

import React, { useEffect, useState } from 'react';
import { useApp } from '@/components/Providers';
import { Badge, Button, Card, DataTable, DateText, EmptyState, ErrorNote, Field, Input, Money, PageHeader, Tabs } from '@/components/ui';
import { ContractsList } from '@/components/contracts/ContractsList';
import { ContractDetailModal } from '@/components/contracts/ContractDetailModal';
import { NewContractModal } from '@/components/contracts/NewContractModal';
import { Ref, name } from '@/components/contracts/shared';
import { localDay } from '@/components/visit-plans/shared';
import { can, useApi, useMe } from '@/lib/hooks';

interface DueInstallment {
  id: string; sequence: number; dueDate: string; amount: string; paidAmount: string; open: string; overdue: boolean;
  contract: { id: string; number: number; months: number; customer: Ref; originRepresentative: Ref | null };
}
interface DueVisit {
  id: string; sequence: number; plannedDate: string; overdue: boolean; allocatedValue: string;
  stages: { stageNo: number; nameAr: string; nameEn: string | null }[];
  contract: { id: string; number: number; customer: Ref };
  filter: { id: string; model: { nameAr: string; nameEn: string | null } } | null;
}

/** Installment and maintenance contracts: the list, what is due to collect, and the maintenance visits due. */
export default function ContractsPage() {
  const { tr } = useApp();
  const me = useMe();
  const [tab, setTab] = useState<'list' | 'installments' | 'visits'>('list');
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const changed = () => setReloadKey((k) => k + 1);
  return (
    <>
      <PageHeader
        title={tr('العقود والأقساط', 'Contracts and installments')}
        sub={tr('فلاتر بالتقسيط وعقود صيانة: مين عليه قسط، ومين عليه زيارة.', 'Filters on installments and maintenance contracts: who owes a payment and who is due a visit.')}
      >
        {can(me, 'contracts:create') ? <Button icon="plus" onClick={() => setCreating(true)}>{tr('عقد جديد', 'New contract')}</Button> : null}
      </PageHeader>
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'list', label: tr('العقود', 'Contracts') },
          { id: 'installments', label: tr('أقساط مستحقة', 'Installments due') },
          { id: 'visits', label: tr('زيارات صيانة مستحقة', 'Maintenance visits due') },
        ]}
      />
      {tab === 'list' ? <ContractsList reloadKey={reloadKey} /> : tab === 'installments' ? <DueInstallments onOpen={setOpenId} reloadKey={reloadKey} /> : <DueVisits onOpen={setOpenId} reloadKey={reloadKey} />}
      {creating ? <NewContractModal onClose={() => setCreating(false)} onCreated={(c) => { setCreating(false); changed(); setOpenId(c.id); }} /> : null}
      {openId ? <ContractDetailModal id={openId} onClose={() => setOpenId(null)} onChanged={changed} /> : null}
    </>
  );
}

function DueInstallments({ onOpen, reloadKey }: { onOpen: (id: string) => void; reloadKey: number }) {
  const { tr, lang } = useApp();
  const [until, setUntil] = useState(localDay(7));
  const { data, error, loading, reload } = useApi<{ until: string; rows: DueInstallment[] }>(until ? `contracts/installments/due?until=${until}` : null);
  useReload(reload, reloadKey);
  const rows = data?.rows ?? [];
  const sum = rows.reduce((s, r) => s + Number(r.open), 0);
  return (
    <Card className="mt-16">
      <div className="form-grid" style={{ padding: '14px 16px 0' }}>
        <Field className="col-3" label={tr('مستحق حتى يوم', 'Due by')}><Input type="date" value={until} onChange={(e) => setUntil(e.target.value)} /></Field>
        <div className="col-9 filters-due-count muted">{data ? <>{tr(`${rows.length} قسط مطلوب تحصيلها، إجمالي`, `${rows.length} installments to collect, total`)} <Money value={sum.toFixed(2)} bold /></> : null}</div>
      </div>
      <ErrorNote error={error} />
      <DataTable<DueInstallment>
        rows={rows}
        rowKey={(r) => r.id}
        loading={loading && !data}
        onRowClick={(r) => onOpen(r.contract.id)}
        empty={<EmptyState icon="check-circle" title={tr('لا توجد أقساط مستحقة حتى هذا اليوم', 'Nothing due by this day')} />}
        columns={[
          { key: 'due', header: tr('الاستحقاق', 'Due'), render: (r) => <><DateText value={r.dueDate} />{r.overdue ? <> <Badge tone="danger">{tr('متأخر', 'Overdue')}</Badge></> : null}</> },
          { key: 'customer', header: tr('العميل', 'Customer'), render: (r) => <>{name(r.contract.customer, lang)}<div className="muted">{r.contract.customer.phone ?? r.contract.customer.code}</div></> },
          { key: 'contract', header: tr('العقد', 'Contract'), render: (r) => <>#{r.contract.number} · {tr(`قسط ${r.sequence} من ${r.contract.months}`, `${r.sequence} of ${r.contract.months}`)}</> },
          { key: 'tech', header: tr('الفني', 'Technician'), render: (r) => (r.contract.originRepresentative ? name(r.contract.originRepresentative, lang) : '—') },
          { key: 'open', header: tr('المطلوب', 'To collect'), align: 'end', render: (r) => <Money value={r.open} bold /> },
        ]}
      />
    </Card>
  );
}

function DueVisits({ onOpen, reloadKey }: { onOpen: (id: string) => void; reloadKey: number }) {
  const { tr, lang } = useApp();
  const [until, setUntil] = useState(localDay(14));
  const { data, error, loading, reload } = useApi<{ until: string; rows: DueVisit[] }>(until ? `contracts/visits/due?until=${until}` : null);
  useReload(reload, reloadKey);
  const rows = data?.rows ?? [];
  return (
    <Card className="mt-16">
      <div className="form-grid" style={{ padding: '14px 16px 0' }}>
        <Field className="col-3" label={tr('مستحقة حتى يوم', 'Due by')}><Input type="date" value={until} onChange={(e) => setUntil(e.target.value)} /></Field>
        <div className="col-9 filters-due-count muted">{data ? tr(`${rows.length} زيارة صيانة، والمتأخر في الأول`, `${rows.length} maintenance visits, overdue first`) : null}</div>
      </div>
      <ErrorNote error={error} />
      <DataTable<DueVisit>
        rows={rows}
        rowKey={(r) => r.id}
        loading={loading && !data}
        onRowClick={(r) => onOpen(r.contract.id)}
        empty={<EmptyState icon="check-circle" title={tr('لا توجد زيارات مستحقة حتى هذا اليوم', 'No visits due by this day')} />}
        columns={[
          { key: 'date', header: tr('الموعد', 'Planned'), render: (r) => <><DateText value={r.plannedDate} />{r.overdue ? <> <Badge tone="danger">{tr('متأخرة', 'Overdue')}</Badge></> : null}</> },
          { key: 'customer', header: tr('العميل', 'Customer'), render: (r) => <>{name(r.contract.customer, lang)}<div className="muted">{r.contract.customer.phone ?? r.contract.customer.code}</div></> },
          { key: 'filter', header: tr('الفلتر', 'Filter'), render: (r) => <>{r.filter ? name(r.filter.model, lang) : '—'}<div className="muted">{tr('عقد', 'Contract')} #{r.contract.number}</div></> },
          { key: 'stages', header: tr('الشمع المطلوب', 'Cartridges'), render: (r) => r.stages.map((s) => `${s.stageNo}. ${name(s, lang)}`).join('، ') },
        ]}
      />
    </Card>
  );
}

function useReload(reload: () => void, key: number) {
  useEffect(() => {
    if (key) reload();
  }, [key, reload]);
}
