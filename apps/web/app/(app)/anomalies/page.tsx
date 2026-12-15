'use client';

import React, { useState } from 'react';
import { useApp } from '@/components/Providers';
import { Badge, BadgeTone, Card, DataTable, EmptyState, ErrorNote, Loading, Money, PageHeader, StatCard, Tabs } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { localDay } from '@/components/visit-plans/shared';

type Severity = 'HIGH' | 'MEDIUM' | 'LOW';
type Category = 'SALES' | 'REPRESENTATIVE' | 'ENTRY';
interface Finding {
  id: string; rule: string; category: Category; severity: Severity;
  titleAr: string; titleEn: string; detailAr: string; detailEn: string;
  date: string | null; representative: string | null; amount: string | null;
}
interface Review {
  from: string; to: string; invoicesReviewed: number;
  totals: { all: number; HIGH: number; MEDIUM: number; LOW: number };
  byCategory: Record<Category, number>;
  findings: Finding[];
}

const TONE: Record<Severity, BadgeTone> = { HIGH: 'danger', MEDIUM: 'warn', LOW: 'info' };

export default function AnomaliesPage() {
  const { tr, lang } = useApp();
  const [days, setDays] = useState<'1' | '7' | '14' | '30'>('7');
  const [cat, setCat] = useState<'ALL' | Category>('ALL');
  const { data, error, loading } = useApi<Review>(`anomalies?from=${localDay(-(Number(days) - 1))}&to=${localDay()}`);
  const sev = (s: Severity) => (s === 'HIGH' ? tr('عالية', 'High') : s === 'MEDIUM' ? tr('متوسطة', 'Medium') : tr('منخفضة', 'Low'));
  const rows = (data?.findings ?? []).filter((f) => cat === 'ALL' || f.category === cat);

  return (
    <>
      <PageHeader
        title={tr('مراجعة الأخطاء', 'Error review')}
        sub={tr('أخطاء المناديب والتسجيل والمبيعات، تُكتشف تلقائيًا من بيانات البرنامج. للقراءة فقط.', 'Representative, registration and sales mistakes found automatically from the data. Read-only.')}
      >
        <Tabs
          value={days}
          onChange={setDays}
          tabs={[
            { id: '1', label: tr('اليوم', 'Today') },
            { id: '7', label: tr('7 أيام', '7 days') },
            { id: '14', label: tr('14 يومًا', '14 days') },
            { id: '30', label: tr('30 يومًا', '30 days') },
          ]}
        />
      </PageHeader>
      <ErrorNote error={error} />
      {loading && !data ? <Loading /> : null}
      {data ? (
        <>
          <div className="kpi-grid">
            <StatCard label={tr('أخطاء عالية الخطورة', 'High severity')} value={data.totals.HIGH} tone="danger" icon="alert" hint={`${data.from} → ${data.to}`} />
            <StatCard label={tr('متوسطة', 'Medium')} value={data.totals.MEDIUM} tone="warn" icon="alert" />
            <StatCard label={tr('منخفضة', 'Low')} value={data.totals.LOW} tone="info" icon="alert" />
            <StatCard label={tr('فواتير تمت مراجعتها', 'Invoices reviewed')} value={data.invoicesReviewed} icon="file" />
          </div>
          <div style={{ marginBottom: 12 }}>
            <Tabs
              value={cat}
              onChange={setCat}
              tabs={[
                { id: 'ALL', label: tr('الكل', 'All'), badge: data.totals.all },
                { id: 'SALES', label: tr('المبيعات', 'Sales'), badge: data.byCategory.SALES },
                { id: 'REPRESENTATIVE', label: tr('المناديب', 'Representatives'), badge: data.byCategory.REPRESENTATIVE },
                { id: 'ENTRY', label: tr('التسجيل والإدخال', 'Entry & registration'), badge: data.byCategory.ENTRY },
              ]}
            />
          </div>
          <Card>
            <DataTable<Finding>
              rows={rows}
              rowKey={(r) => r.id}
              columns={[
                { key: 'sev', header: tr('الخطورة', 'Severity'), width: '110px', render: (r) => <Badge tone={TONE[r.severity]}>{sev(r.severity)}</Badge> },
                { key: 'title', header: tr('الخطأ', 'Issue'), render: (r) => <strong>{lang === 'ar' ? r.titleAr : r.titleEn}</strong> },
                { key: 'detail', header: tr('التفاصيل', 'Details'), render: (r) => (lang === 'ar' ? r.detailAr : r.detailEn) },
                { key: 'rep', header: tr('المندوب', 'Representative'), render: (r) => r.representative ?? '—' },
                { key: 'date', header: tr('التاريخ', 'Date'), width: '110px', render: (r) => r.date ?? '—' },
                { key: 'amt', header: tr('المبلغ', 'Amount'), align: 'end', render: (r) => (r.amount ? <Money value={r.amount} /> : '—') },
              ]}
              empty={<EmptyState title={tr('لا توجد أخطاء في هذه الفترة', 'No issues in this period')} sub={tr('كل ما تمت مراجعته سليم.', 'Everything reviewed looks fine.')} />}
            />
          </Card>
          <div className="muted text-sm" style={{ marginTop: 10 }}>
            {tr('هذه تنبيهات للمراجعة وليست اتهامًا: قد يكون لبعضها سبب مقبول.', 'These are prompts to review, not accusations: some may have a valid reason.')}
          </div>
        </>
      ) : null}
    </>
  );
}
