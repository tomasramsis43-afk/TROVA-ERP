'use client';

import Link from 'next/link';
import React, { useState } from 'react';
import { useApp } from '@/components/Providers';
import { Button, Card, CardHead, DataTable, DateText, DetailGrid, EmptyState, ErrorNote, Field, Loading, Money, PageHeader } from '@/components/ui';
import { ActivityForm } from '@/components/crm/ActivityForm';
import { ACTIVITY_TYPES, CustomerPicker, CustomerRef, PRIORITIES, TICKET_STATUSES, Tag, label } from '@/components/crm/shared';
import { can, useApi, useMe, useUrlParam } from '@/lib/hooks';

interface Profile {
  customer: CustomerRef & { address: string | null; isActive: boolean };
  sales: { count: number; total: string; lastInvoiceDate: string | null } | null;
  invoices: { id: string; number: number; kind: string; status: string; invoiceDate: string; total: string }[] | null;
  visits: { id: string; visitDate: string; outcome: string; note: string | null }[] | null;
  tickets: { id: string; number: number; subject: string; priority: string; status: string; createdAt: string }[];
  activities: { id: string; type: string; subject: string; outcome: string | null; dueAt: string; doneAt: string | null; assigneeName: string | null }[];
}

const VISIT_OUTCOMES: Record<string, [string, string]> = {
  SALE: ['تم البيع', 'Sale'],
  COLLECTION: ['تم التحصيل', 'Collection'],
  NO_ORDER: ['بدون طلب', 'No order'],
  SHOP_CLOSED: ['المحل مغلق', 'Shop closed'],
  NOT_REACHED: ['لم يتم الوصول', 'Not reached'],
};

export default function CustomerProfilePage() {
  const { tr } = useApp();
  const fromUrl = useUrlParam('id');
  const [picked, setPicked] = useState<CustomerRef | null>(null);
  const id = picked?.id ?? fromUrl;
  return (
    <>
      <PageHeader title={tr('ملف العميل الشامل', 'Customer 360')} />
      <Card style={{ marginBottom: 16, padding: 16 }}>
        <Field label={tr('العميل', 'Customer')} className="col-12"><CustomerPicker value={picked} onChange={setPicked} /></Field>
      </Card>
      {id ? <Profile key={id} id={id} /> : <EmptyState title={tr('اختر عميلًا', 'Choose a customer')} />}
    </>
  );
}

function Profile({ id }: { id: string }) {
  const { tr } = useApp();
  const me = useMe();
  const { data, error, loading, reload } = useApi<Profile>(`crm/customers/${id}`);
  const [adding, setAdding] = useState(false);
  if (error) return <ErrorNote error={error} />;
  if (loading || !data) return <Loading />;
  const c = data.customer;

  return (
    <>
      <Card style={{ padding: 16 }}>
        <DetailGrid
          items={[
            { label: tr('العميل', 'Customer'), value: `${c.code} · ${c.nameAr}` },
            { label: tr('الهاتف', 'Phone'), value: <span dir="ltr">{c.phone ?? '—'}</span> },
            { label: tr('العنوان', 'Address'), value: c.address ?? '—' },
            ...(data.sales
              ? [
                  { label: tr('عدد الفواتير', 'Invoices'), value: data.sales.count },
                  { label: tr('إجمالي المشتريات', 'Total bought'), value: <Money value={data.sales.total} /> },
                  { label: tr('آخر فاتورة', 'Last invoice'), value: <DateText value={data.sales.lastInvoiceDate} /> },
                ]
              : []),
          ]}
        />
      </Card>

      <Card style={{ marginTop: 16 }}>
        <CardHead title={tr('المتابعات', 'Follow-ups')}>
          {can(me, 'crm:create') ? <Button size="sm" icon="plus" onClick={() => setAdding(true)}>{tr('متابعة', 'Follow-up')}</Button> : null}
        </CardHead>
        <DataTable
          rows={data.activities}
          rowKey={(r) => r.id}
          empty={<EmptyState title={tr('لا توجد متابعات', 'No follow-ups')} />}
          columns={[
            { key: 'type', header: tr('النوع', 'Type'), render: (r) => label(ACTIVITY_TYPES, r.type, tr) },
            { key: 'subject', header: tr('الموضوع', 'Subject'), render: (r) => <>{r.subject}{r.outcome ? <div className="muted">{r.outcome}</div> : null}</> },
            { key: 'due', header: tr('الموعد', 'Due'), render: (r) => <DateText value={r.dueAt} time /> },
            { key: 'done', header: tr('تمت', 'Done'), render: (r) => (r.doneAt ? <DateText value={r.doneAt} time /> : '—') },
            { key: 'who', header: tr('المسؤول', 'Assignee'), render: (r) => r.assigneeName ?? '—' },
          ]}
        />
      </Card>

      <Card style={{ marginTop: 16 }}>
        <CardHead title={tr('الشكاوى والطلبات', 'Tickets')}>
          <Link href="/crm/tickets">{tr('كل الطلبات', 'All tickets')}</Link>
        </CardHead>
        <DataTable
          rows={data.tickets}
          rowKey={(r) => r.id}
          empty={<EmptyState title={tr('لا توجد طلبات', 'No tickets')} />}
          columns={[
            { key: 'no', header: '#', render: (r) => <span className="tree-code">{r.number}</span> },
            { key: 'subject', header: tr('الموضوع', 'Subject'), render: (r) => r.subject },
            { key: 'priority', header: tr('الأولوية', 'Priority'), render: (r) => <Tag map={PRIORITIES} value={r.priority} /> },
            { key: 'status', header: tr('الحالة', 'Status'), render: (r) => <Tag map={TICKET_STATUSES} value={r.status} /> },
            { key: 'date', header: tr('التاريخ', 'Date'), render: (r) => <DateText value={r.createdAt} /> },
          ]}
        />
      </Card>

      {data.invoices ? (
        <Card style={{ marginTop: 16 }}>
          <CardHead title={tr('آخر الفواتير', 'Recent invoices')} />
          <DataTable
            rows={data.invoices}
            rowKey={(r) => r.id}
            empty={<EmptyState title={tr('لا توجد فواتير', 'No invoices')} />}
            columns={[
              { key: 'no', header: '#', render: (r) => <Link href={`/sales?id=${r.id}`}>{r.number}</Link> },
              { key: 'kind', header: tr('النوع', 'Kind'), render: (r) => (r.kind === 'RETURN' ? tr('مرتجع', 'Return') : tr('بيع', 'Sale')) },
              { key: 'status', header: tr('الحالة', 'Status'), render: (r) => (r.status === 'CANCELLED' ? tr('ملغاة', 'Cancelled') : tr('مرحلة', 'Posted')) },
              { key: 'date', header: tr('التاريخ', 'Date'), render: (r) => <DateText value={r.invoiceDate} /> },
              { key: 'total', header: tr('الإجمالي', 'Total'), align: 'end', render: (r) => <Money value={r.total} /> },
            ]}
          />
        </Card>
      ) : null}

      {data.visits ? (
        <Card style={{ marginTop: 16 }}>
          <CardHead title={tr('زيارات المناديب', 'Rep visits')} />
          <DataTable
            rows={data.visits}
            rowKey={(r) => r.id}
            empty={<EmptyState title={tr('لا توجد زيارات', 'No visits')} />}
            columns={[
              { key: 'date', header: tr('التاريخ', 'Date'), render: (r) => <DateText value={r.visitDate} /> },
              { key: 'outcome', header: tr('النتيجة', 'Outcome'), render: (r) => label(VISIT_OUTCOMES, r.outcome, tr) },
              { key: 'note', header: tr('ملاحظة', 'Note'), render: (r) => r.note ?? '—' },
            ]}
          />
        </Card>
      ) : null}
      {adding ? <ActivityForm link={{ customerId: id }} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); reload(); }} /> : null}
    </>
  );
}
