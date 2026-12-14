'use client';

import React, { useState } from 'react';
import { useApp } from '@/components/Providers';
import { Badge, Button, Card, DataTable, EmptyState, ErrorNote, Field, Input, PageHeader, Select } from '@/components/ui';
import { PlanDetailModal } from '@/components/visit-plans/PlanDetailModal';
import { PlanEditor } from '@/components/visit-plans/PlanEditor';
import { PlanSummary, RepRef, localDay, planStatus } from '@/components/visit-plans/shared';
import { queryString } from '@/lib/format';
import { can, useArray, useMe } from '@/lib/hooks';

/** Customer service prepares each representative's day, sends it to their phone and follows the results. */
export default function VisitPlansPage() {
  const { tr } = useApp();
  const me = useMe();
  const canCreate = can(me, 'visit_plans:create');
  const [from, setFrom] = useState(localDay());
  const [to, setTo] = useState(localDay(1));
  const [repId, setRepId] = useState('');
  const [status, setStatus] = useState('');
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const reps = useArray<RepRef>(canCreate ? 'visit-plans/representatives' : null);
  const { data, error, loading, reload } = useArray<PlanSummary>(`visit-plans${queryString({ from, to, representativeId: repId, status })}`);

  return (
    <>
      <PageHeader
        title={tr('خطط زيارات المناديب', 'Representatives’ visit plans')}
        sub={tr('جهّز يوم كل مندوب وأرسله إلى هاتفه، ثم تابع ما تم في كل زيارة.', 'Prepare each representative’s day, send it to their phone, then follow every visit.')}
      >
        {canCreate ? <Button icon="plus" onClick={() => setCreating(true)}>{tr('خطة جديدة', 'New plan')}</Button> : null}
      </PageHeader>
      <Card>
        <div className="form-grid" style={{ padding: '14px 16px 0' }}>
          <Field className="col-3" label={tr('من يوم', 'From')}><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field className="col-3" label={tr('إلى يوم', 'To')}><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          {canCreate ? (
            <Field className="col-3" label={tr('المندوب', 'Representative')}>
              <Select value={repId} onChange={(e) => setRepId(e.target.value)}>
                <option value="">{tr('الكل', 'All')}</option>
                {(reps.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.code} · {r.nameAr}</option>)}
              </Select>
            </Field>
          ) : null}
          <Field className="col-3" label={tr('الحالة', 'Status')}>
            <Select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">{tr('الكل', 'All')}</option>
              <option value="DRAFT">{tr('مسودة', 'Draft')}</option>
              <option value="SENT">{tr('أُرسلت', 'Sent')}</option>
              <option value="CANCELLED">{tr('ملغاة', 'Cancelled')}</option>
            </Select>
          </Field>
        </div>
        <ErrorNote error={error} />
        <DataTable<PlanSummary>
          rows={data ?? []}
          rowKey={(r) => r.id}
          loading={loading && !data}
          onRowClick={(r) => setOpenId(r.id)}
          empty={
            <EmptyState
              title={tr('لا توجد خطط في هذه الفترة', 'No plans in this period')}
              sub={canCreate ? tr('ابدأ بخطة جديدة لمندوب.', 'Start with a new plan for a representative.') : undefined}
            />
          }
          columns={[
            { key: 'day', header: tr('اليوم', 'Day'), render: (r) => r.planDate },
            { key: 'rep', header: tr('المندوب', 'Representative'), render: (r) => <>{r.representative.nameAr}<div className="muted">{r.representative.code}</div></> },
            { key: 'status', header: tr('الحالة', 'Status'), render: (r) => { const s = planStatus(r.status, tr); return <Badge tone={s.tone}>{s.label}</Badge>; } },
            {
              key: 'progress',
              header: tr('التقدم', 'Progress'),
              render: (r) => (
                <div className="plan-progress" title={`${r.visited} / ${r.total}`}>
                  <span className="plan-progress-bar"><span style={{ inlineSize: `${r.total ? Math.round((r.visited / r.total) * 100) : 0}%` }} /></span>
                  <span>{r.visited} / {r.total}</span>
                  {r.missed ? <Badge tone="danger">{tr('فاتت', 'Missed')} {r.missed}</Badge> : null}
                </div>
              ),
            },
            { key: 'notes', header: tr('تعليمات', 'Instructions'), render: (r) => <span className="muted">{r.notes ?? '—'}</span> },
            { key: 'open', header: '', align: 'end', render: (r) => <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setOpenId(r.id); }}>{tr('عرض', 'Open')}</Button> },
          ]}
        />
      </Card>
      {creating ? <PlanEditor onClose={() => setCreating(false)} onSaved={(p) => { setCreating(false); reload(); setOpenId(p.id); }} /> : null}
      {openId ? <PlanDetailModal id={openId} onClose={() => setOpenId(null)} onChanged={reload} /> : null}
    </>
  );
}
