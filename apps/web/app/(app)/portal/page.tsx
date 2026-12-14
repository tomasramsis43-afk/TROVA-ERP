'use client';

import React, { useState } from 'react';
import { useApp } from '@/components/Providers';
import { Badge, Button, Card, CardHead, DataTable, DateText, EmptyState, ErrorNote, Field, Input, Loading, Money, PageHeader, Select } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { queryString, today } from '@/lib/format';

interface Party { id: string; code: string; nameAr: string; nameEn: string | null; phone?: string | null; address?: string | null }
interface PortalMe { type: 'CUSTOMER' | 'SUPPLIER'; party: Party }
interface StmtRow { entryId: string; entryNumber: number; entryDate: string; createdAt?: string; description: string; debit: string; credit: string; balance: string }
interface Statement { openingBalance: string; rows: StmtRow[]; closingBalance: string }
interface Invoice { id: string; number: number; invoiceDate: string; total: string; status: string; kind: string }

export default function PortalPage() {
  const { tr, lang } = useApp();
  const me = useApi<PortalMe>('portal/me');
  const [tab, setTab] = useState<'statement' | 'invoices'>('statement');
  const [from, setFrom] = useState(new Date().toISOString().slice(0, 7) + '-01');
  const [to, setTo] = useState(today());

  const statement = useApi<Statement>(tab === 'statement' ? `portal/statement${queryString({ from, to })}` : null);
  const invoices = useApi<Invoice[]>(tab === 'invoices' ? `portal/invoices${queryString({ from, to })}` : null);

  if (me.loading && !me.data) return <Loading />;
  if (me.error) return <ErrorNote error={me.error} />;
  if (!me.data) return null;

  const party = me.data.party;
  const isCustomer = me.data.type === 'CUSTOMER';

  return (
    <>
      <PageHeader
        title={tr('بوابة الخدمة', 'Self-service portal')}
        sub={isCustomer ? tr('كشف حساب وفواتير العميل', 'Customer statement and invoices') : tr('كشف حساب وفواتير المورد', 'Supplier statement and invoices')}
      />
      <Card style={{ marginBottom: 16 }}>
        <div style={{ padding: 16, display: 'flex', gap: 24, flexWrap: 'wrap' }}>
          <div><span className="muted">{tr('الكود', 'Code')}:</span> <span className="tree-code">{party.code}</span></div>
          <div><span className="muted">{tr('الاسم', 'Name')}:</span> <span className="fw-600">{lang === 'ar' ? party.nameAr : party.nameEn || party.nameAr}</span></div>
          {party.phone ? <div><span className="muted">{tr('الهاتف', 'Phone')}:</span> <span dir="ltr">{party.phone}</span></div> : null}
        </div>
      </Card>

      <div style={{ marginBottom: 16 }}>
        <div className="tabs">
          <button className={`tab ${tab === 'statement' ? 'active' : ''}`} onClick={() => setTab('statement')}>{tr('كشف حساب', 'Statement')}</button>
          <button className={`tab ${tab === 'invoices' ? 'active' : ''}`} onClick={() => setTab('invoices')}>{tr('الفواتير', 'Invoices')}</button>
        </div>
      </div>

      <div className="toolbar" style={{ marginBottom: 12 }}>
        <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: 150 }} dir="ltr" />
        <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 150 }} dir="ltr" />
      </div>

      {tab === 'statement' ? (
        statement.loading && !statement.data ? <Loading /> : statement.error ? <ErrorNote error={statement.error} /> : statement.data ? (
          <Card>
            <CardHead title={tr('كشف حساب', 'Statement')} sub={`${tr('افتتاحي', 'Opening')}: ${statement.data.openingBalance}`} />
            <DataTable<StmtRow>
              rows={statement.data.rows}
              rowKey={(r) => r.entryId}
              columns={[
                { key: 'date', header: tr('التاريخ', 'Date'), render: (r) => <DateText value={r.entryDate} time={Boolean(r.createdAt)} /> },
                { key: 'desc', header: tr('الوصف', 'Description'), render: (r) => r.description },
                { key: 'debit', header: tr('مدين', 'Debit'), align: 'end', render: (r) => <Money value={r.debit} /> },
                { key: 'credit', header: tr('دائن', 'Credit'), align: 'end', render: (r) => <Money value={r.credit} /> },
                { key: 'balance', header: tr('الرصيد', 'Balance'), align: 'end', render: (r) => <Money value={r.balance} bold /> },
              ]}
              empty={<EmptyState title={tr('لا توجد حركات', 'No movements')} />}
            />
            <div style={{ padding: 12, textAlign: 'end', fontWeight: 700 }}>
              {tr('ختامي', 'Closing')}: <Money value={statement.data.closingBalance} bold />
            </div>
          </Card>
        ) : null
      ) : null}

      {tab === 'invoices' ? (
        invoices.loading && !invoices.data ? <Loading /> : invoices.error ? <ErrorNote error={invoices.error} /> : invoices.data ? (
          <Card>
            <DataTable<Invoice>
              rows={invoices.data}
              rowKey={(r) => r.id}
              columns={[
                { key: 'num', header: tr('الرقم', 'Number'), render: (r) => <span className="tree-code">{r.number}</span> },
                { key: 'date', header: tr('التاريخ', 'Date'), render: (r) => <DateText value={r.invoiceDate} /> },
                { key: 'type', header: tr('النوع', 'Type'), render: (r) => r.kind === 'RETURN' ? tr('مرتجع', 'Return') : tr('فاتورة', 'Invoice') },
                { key: 'status', header: tr('الحالة', 'Status'), render: (r) => r.status === 'POSTED' ? <Badge tone="ok">{tr('مرحّل', 'Posted')}</Badge> : <Badge tone="danger">{tr('ملغي', 'Cancelled')}</Badge> },
                { key: 'total', header: tr('الإجمالي', 'Total'), align: 'end', render: (r) => <Money value={r.total} bold /> },
              ]}
              empty={<EmptyState title={tr('لا توجد فواتير', 'No invoices')} />}
            />
          </Card>
        ) : null
      ) : null}
    </>
  );
}