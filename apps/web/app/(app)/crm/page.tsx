'use client';

import Link from 'next/link';
import React, { useState } from 'react';
import { useApp } from '@/components/Providers';
import { Card, CardHead, DataTable, DateText, EmptyState, ErrorNote, Loading, Money, PageHeader, Pagination, Select, StatCard } from '@/components/ui';
import { CustomerRef, LEAD_STAGES, TICKET_TYPES, endOfToday, label } from '@/components/crm/shared';
import { can, useApi, useMe, usePaged } from '@/lib/hooks';

interface Summary {
  openTickets: number;
  overdueTickets: number;
  overdueFollowUps: number;
  todayFollowUps: number;
  satisfaction: { average: number | null; count: number };
  ticketsByType: { type: string; count: number }[];
  pipeline: { stage: string; count: number; value: string }[];
}

export default function CrmDashboardPage() {
  const { tr } = useApp();
  const me = useMe();
  const [dayEnd] = useState(endOfToday);
  const { data, error, loading } = useApi<Summary>(`crm/summary?dayEnd=${encodeURIComponent(dayEnd)}`);
  const stages = Object.keys(LEAD_STAGES).map((stage) => data?.pipeline.find((p) => p.stage === stage) ?? { stage, count: 0, value: '0' });

  return (
    <>
      <PageHeader title={tr('لوحة خدمة العملاء', 'Customer service')} />
      <ErrorNote error={error} />
      {loading && !data ? <Loading /> : null}
      {data ? (
        <>
          <div className="kpi-grid">
            <StatCard label={tr('شكاوى وطلبات مفتوحة', 'Open tickets')} value={<Link href="/crm/tickets">{data.openTickets}</Link>} />
            <StatCard label={tr('تجاوزت مهلة الحل', 'Past due')} value={<Link href="/crm/tickets?overdue=true">{data.overdueTickets}</Link>} tone={data.overdueTickets ? 'danger' : undefined} />
            <StatCard label={tr('متابعات اليوم', 'Follow-ups today')} value={<Link href="/crm/follow-ups?view=today">{data.todayFollowUps}</Link>} />
            <StatCard label={tr('متابعات متأخرة', 'Overdue follow-ups')} value={<Link href="/crm/follow-ups?view=overdue">{data.overdueFollowUps}</Link>} tone={data.overdueFollowUps ? 'warn' : undefined} />
            <StatCard
              label={tr('رضا العملاء', 'Satisfaction')}
              value={data.satisfaction.average === null ? '—' : <span dir="ltr">{data.satisfaction.average.toFixed(1)} / 5</span>}
              hint={tr(`${data.satisfaction.count} تقييم`, `${data.satisfaction.count} ratings`)}
            />
          </div>
          <Card style={{ marginTop: 16 }}>
            <CardHead title={tr('مراحل العملاء المحتملين', 'Sales pipeline')} />
            <DataTable
              rows={stages}
              rowKey={(r) => r.stage}
              columns={[
                { key: 'stage', header: tr('المرحلة', 'Stage'), render: (r) => label(LEAD_STAGES, r.stage, tr) },
                { key: 'count', header: tr('العدد', 'Count'), align: 'center', render: (r) => r.count },
                { key: 'value', header: tr('القيمة المتوقعة', 'Expected value'), align: 'end', render: (r) => <Money value={r.value} /> },
              ]}
            />
          </Card>
          {data.ticketsByType.length ? (
            <Card style={{ marginTop: 16 }}>
              <CardHead title={tr('المفتوح حسب النوع', 'Open by type')} />
              <DataTable
                rows={data.ticketsByType}
                rowKey={(r) => r.type}
                columns={[
                  { key: 'type', header: tr('النوع', 'Type'), render: (r) => label(TICKET_TYPES, r.type, tr) },
                  { key: 'count', header: tr('العدد', 'Count'), align: 'end', render: (r) => r.count },
                ]}
              />
            </Card>
          ) : null}
        </>
      ) : null}
      {can(me, 'sales:view') ? <InactiveCustomers /> : null}
    </>
  );
}

function InactiveCustomers() {
  const { tr } = useApp();
  const [days, setDays] = useState('60');
  const [page, setPage] = useState(1);
  const { data, error, loading } = usePaged<CustomerRef & { lastInvoiceDate: string | null }>(`crm/inactive-customers?days=${days}&page=${page}&pageSize=10`);
  return (
    <Card style={{ marginTop: 16 }}>
      <CardHead title={tr('عملاء توقفوا عن الشراء', 'Customers who stopped buying')}>
        <Select value={days} onChange={(e) => { setDays(e.target.value); setPage(1); }} aria-label={tr('المدة', 'Period')}>
          {['30', '60', '90', '180'].map((d) => <option key={d} value={d}>{tr(`منذ ${d} يوم`, `${d} days`)}</option>)}
        </Select>
      </CardHead>
      <ErrorNote error={error} />
      <DataTable
        rows={data?.items ?? []}
        rowKey={(r) => r.id}
        loading={loading && !data}
        empty={<EmptyState title={tr('لا يوجد', 'None')} />}
        columns={[
          { key: 'name', header: tr('العميل', 'Customer'), render: (r) => <Link href={`/crm/customers?id=${r.id}`}>{r.code} · {r.nameAr}</Link> },
          { key: 'phone', header: tr('الهاتف', 'Phone'), render: (r) => <span dir="ltr">{r.phone ?? '—'}</span> },
          { key: 'last', header: tr('آخر فاتورة', 'Last invoice'), align: 'end', render: (r) => <DateText value={r.lastInvoiceDate} /> },
        ]}
      />
      {data ? <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /> : null}
    </Card>
  );
}
