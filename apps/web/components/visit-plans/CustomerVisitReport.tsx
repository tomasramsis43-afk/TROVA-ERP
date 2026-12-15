'use client';

import React, { useMemo, useState } from 'react';
import { useApp } from '@/components/Providers';
import { Badge, Button, Card, DataTable, DateText, ErrorNote, Field, Input, Loading, Select, StatCard } from '@/components/ui';
import { download } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { visitOutcomeLabel, visitOutcomeTone } from '@/lib/visits';
import { StopStatus, localDay, purposeLabel, stopStatus } from './shared';

interface Rep { id: string; code: string; nameAr: string; nameEn: string | null }
interface Row {
  date: string;
  status: StopStatus;
  planned: boolean;
  purpose: string | null;
  timeWindow: string | null;
  officeNote: string | null;
  outcome: string | null;
  visitNote: string | null;
  visitedAt: string | null;
  representative: Rep | null;
}
interface Report {
  from: string;
  to: string;
  summary: {
    visits: number;
    byOutcome: Record<string, number>;
    planned: number;
    plannedDone: number;
    missed: number;
    upcoming: number;
    completionRate: number | null;
    lastVisit: { date: string; outcome: string; representative: Rep | null } | null;
    nextPlanned: { date: string; purpose: string; timeWindow: string | null; representative: Rep | null } | null;
  };
  rows: Row[];
}

/** One customer's visit history: done, planned and missed visits in a period, with a summary and Excel/PDF export. */
export function CustomerVisitReport({ customerId }: { customerId: string }) {
  const { tr, lang } = useApp();
  const [from, setFrom] = useState(localDay(-180));
  const [to, setTo] = useState(localDay(30));
  const [status, setStatus] = useState<'' | StopStatus>('');
  const qs = `from=${from}&to=${to}`;
  const { data, error, loading } = useApi<Report>(from && to ? `visit-plans/customer/${customerId}/report?${qs}` : null);
  const rows = useMemo(() => (data?.rows ?? []).filter((r) => !status || r.status === status), [data, status]);
  const repName = (r: Rep | null) => (r ? (lang === 'ar' ? r.nameAr : r.nameEn || r.nameAr) : '—');
  const exportUrl = (format: 'xlsx' | 'pdf') => `visit-plans/customer/${customerId}/report/export?${qs}&format=${format}&lang=${lang}`;
  const s = data?.summary;

  return (
    <div className="mt-16">
      <Card>
        <div className="form-grid" style={{ padding: '14px 16px' }}>
          <Field className="col-3" label={tr('من', 'From')}><Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field className="col-3" label={tr('إلى', 'To')}><Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field>
          <Field className="col-3" label={tr('الحالة', 'Status')}>
            <Select value={status} onChange={(e) => setStatus(e.target.value as '' | StopStatus)}>
              <option value="">{tr('الكل', 'All')}</option>
              <option value="VISITED">{tr('تمت', 'Done')}</option>
              <option value="PENDING">{tr('مخططة', 'Planned')}</option>
              <option value="MISSED">{tr('فاتت', 'Missed')}</option>
            </Select>
          </Field>
          <div className="col-3 visit-report-actions">
            <Button variant="soft" icon="download" onClick={() => download(exportUrl('xlsx'))} disabled={!data}>Excel</Button>
            <Button variant="soft" icon="print" onClick={() => download(exportUrl('pdf'))} disabled={!data}>{tr('طباعة PDF', 'Print PDF')}</Button>
          </div>
        </div>
      </Card>

      <ErrorNote error={error} />
      {loading && !data ? <Loading /> : null}

      {s ? (
        <div className="kpi-grid" style={{ marginTop: 14 }}>
          <StatCard
            icon="check-circle"
            label={tr('زيارات تمت', 'Visits done')}
            value={s.visits}
            hint={Object.entries(s.byOutcome).map(([k, n]) => `${visitOutcomeLabel(k, tr)} ${n}`).join(' · ') || undefined}
          />
          <StatCard
            icon="route"
            label={tr('الالتزام بالخطة', 'Plan completion')}
            value={s.completionRate === null ? '—' : `${s.completionRate}%`}
            hint={tr(`${s.plannedDone} من ${s.planned} مخططة`, `${s.plannedDone} of ${s.planned} planned`)}
            tone={s.completionRate !== null && s.completionRate < 70 ? 'warn' : undefined}
          />
          <StatCard icon="alert" label={tr('زيارات فاتت', 'Missed visits')} value={s.missed} tone={s.missed ? 'danger' : undefined} />
          <StatCard
            icon="clock"
            label={tr('آخر زيارة', 'Last visit')}
            value={s.lastVisit ? <DateText value={s.lastVisit.date} /> : '—'}
            hint={s.lastVisit ? `${visitOutcomeLabel(s.lastVisit.outcome, tr)} · ${repName(s.lastVisit.representative)}` : tr('لا توجد زيارات في الفترة', 'No visits in this period')}
          />
          <StatCard
            icon="calendar"
            label={tr('الزيارة القادمة', 'Next visit')}
            value={s.nextPlanned ? <DateText value={s.nextPlanned.date} /> : '—'}
            hint={s.nextPlanned
              ? [purposeLabel(s.nextPlanned.purpose, tr), s.nextPlanned.timeWindow, repName(s.nextPlanned.representative)].filter(Boolean).join(' · ')
              : tr('لا توجد زيارة مخططة', 'No visit planned')}
            tone="info"
          />
        </div>
      ) : null}

      {data ? (
        <Card>
          <DataTable<Row>
            rows={rows}
            rowKey={(r, i) => `${r.date}-${r.representative?.id ?? ''}-${i}`}
            empty={<div className="empty">{tr('لا توجد زيارات في هذه الفترة', 'No visits in this period')}</div>}
            columns={[
              { key: 'date', header: tr('التاريخ', 'Date'), width: '110px', render: (r) => <DateText value={r.date} /> },
              { key: 'status', header: tr('الحالة', 'Status'), render: (r) => { const st = stopStatus(r.status, tr); return <Badge tone={st.tone}>{st.label}</Badge>; } },
              { key: 'rep', header: tr('المندوب', 'Representative'), render: (r) => repName(r.representative) },
              {
                key: 'purpose',
                header: tr('الغرض', 'Purpose'),
                render: (r) => (r.purpose ? <>{purposeLabel(r.purpose, tr)}{r.timeWindow ? <div className="muted">{r.timeWindow}</div> : null}</> : <span className="muted">{tr('زيارة خارج الخطة', 'Unplanned')}</span>),
              },
              { key: 'outcome', header: tr('النتيجة', 'Outcome'), render: (r) => (r.outcome ? <Badge tone={visitOutcomeTone(r.outcome)}>{visitOutcomeLabel(r.outcome, tr)}</Badge> : '—') },
              {
                key: 'notes',
                header: tr('ملاحظات', 'Notes'),
                render: (r) => (
                  <>
                    {r.officeNote ? <div><span className="muted">{tr('المكتب:', 'Office:')}</span> {r.officeNote}</div> : null}
                    {r.visitNote ? <div><span className="muted">{tr('المندوب:', 'Rep:')}</span> {r.visitNote}</div> : null}
                    {!r.officeNote && !r.visitNote ? '—' : null}
                  </>
                ),
              },
            ]}
          />
        </Card>
      ) : null}
    </div>
  );
}
