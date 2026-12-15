'use client';

import Link from 'next/link';
import React, { useState } from 'react';
import { useApp } from '@/components/Providers';
import { Badge, Button, Card, DataTable, DateText, EmptyState, ErrorNote, Field, Input, PageHeader, Tabs } from '@/components/ui';
import { FilterModelEditor } from '@/components/filters/FilterModelEditor';
import { CustomerFilter, FilterModel, StageRow, monthsLabel, stageState } from '@/components/filters/shared';
import { localDay } from '@/components/visit-plans/shared';
import { can, useApi, useArray, useMe } from '@/lib/hooks';

interface DueRow extends CustomerFilter {
  customer: { id: string; code: string; nameAr: string; nameEn: string | null; phone: string | null; address: string | null };
  dueStages: StageRow[];
  firstDue: string;
}
interface DueResult { until: string; today: string; count: number; rows: DueRow[] }

/** Cartridge changes due for customer service to plan, and the filter models with each stage's change interval. */
export default function FiltersPage() {
  const { tr } = useApp();
  const me = useMe();
  const [tab, setTab] = useState<'due' | 'models'>('due');
  return (
    <>
      <PageHeader
        title={tr('الفلاتر ومواعيد الشمع', 'Filters and cartridge schedule')}
        sub={tr('اعرف مين عليه تغيير شمع، وحدد كل شمعة بتتغير كل كام شهر.', 'See which customers have cartridges due, and set how often each cartridge is changed.')}
      />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'due', label: tr('الشمع المستحق', 'Due cartridges') },
          { id: 'models', label: tr('موديلات الفلاتر', 'Filter models') },
        ]}
      />
      {tab === 'due' ? <DueList /> : <Models canEdit={can(me, 'settings:update')} />}
    </>
  );
}

function DueList() {
  const { tr, lang } = useApp();
  const [until, setUntil] = useState(localDay(14));
  const { data, error, loading } = useApi<DueResult>(until ? `filters/due?until=${until}` : null);
  const name = (x: { nameAr: string; nameEn: string | null }) => (lang === 'ar' ? x.nameAr : x.nameEn || x.nameAr);
  return (
    <Card className="mt-16">
      <div className="form-grid" style={{ padding: '14px 16px 0' }}>
        <Field className="col-3" label={tr('مستحق حتى يوم', 'Due by')}><Input type="date" value={until} onChange={(e) => setUntil(e.target.value)} /></Field>
        <div className="col-9 filters-due-count muted">
          {data ? tr(`${data.count} فلتر عليه تغيير شمع، والمتأخر في الأول`, `${data.count} filters with cartridges due, overdue first`) : null}
        </div>
      </div>
      <ErrorNote error={error} />
      <DataTable<DueRow>
        rows={data?.rows ?? []}
        rowKey={(r) => r.id}
        loading={loading && !data}
        empty={<EmptyState icon="check-circle" title={tr('لا يوجد شمع مستحق حتى هذا اليوم', 'No cartridges due by this day')} />}
        columns={[
          {
            key: 'customer',
            header: tr('العميل', 'Customer'),
            render: (r) => (
              <>
                <Link href={`/crm/customers?id=${r.customer.id}`}>{name(r.customer)}</Link>
                <div className="muted">{[r.customer.code, r.customer.phone].filter(Boolean).join(' · ')}</div>
              </>
            ),
          },
          { key: 'address', header: tr('العنوان', 'Address'), render: (r) => r.customer.address || '—' },
          { key: 'model', header: tr('الفلتر', 'Filter'), render: (r) => <>{name(r.model)}{r.serialNo ? <div className="muted">{r.serialNo}</div> : null}</> },
          {
            key: 'stages',
            header: tr('الشمع المستحق', 'Cartridges due'),
            render: (r) => (
              <div className="due-stages">
                {r.dueStages.map((s) => {
                  const st = stageState(s.state, tr);
                  return <Badge key={s.stageNo} tone={st.tone}>{s.stageNo}. {name(s)}</Badge>;
                })}
              </div>
            ),
          },
          { key: 'first', header: tr('أقرب موعد', 'Earliest due'), render: (r) => <DateText value={r.firstDue} /> },
        ]}
      />
    </Card>
  );
}

function Models({ canEdit }: { canEdit: boolean }) {
  const { tr, lang } = useApp();
  const { data, error, loading, reload } = useArray<FilterModel>('filters/models?all=true');
  const [editing, setEditing] = useState<FilterModel | 'new' | null>(null);
  return (
    <div className="mt-16">
      <div className="filters-head">
        <p className="muted">
          {canEdit
            ? tr('اضغط على الموديل لتعديل مدة كل شمعة.', 'Click a model to change each cartridge’s interval.')
            : tr('تعديل المواعيد متاح لمن لديه صلاحية الإعدادات.', 'Changing intervals needs the settings permission.')}
        </p>
        {canEdit ? <Button icon="plus" onClick={() => setEditing('new')}>{tr('موديل جديد', 'New model')}</Button> : null}
      </div>
      <ErrorNote error={error} />
      {loading && !data ? null : (data ?? []).length === 0 ? <Card><EmptyState icon="layers" title={tr('لا توجد موديلات فلاتر', 'No filter models')} /></Card> : null}
      <div className="filter-models">
        {(data ?? []).map((m) => (
          <Card key={m.id} className={`filter-model${m.isActive ? '' : ' is-inactive'}`}>
            <button type="button" className="filter-model-btn" onClick={() => canEdit && setEditing(m)} disabled={!canEdit} aria-label={canEdit ? tr(`تعديل ${m.nameAr}`, `Edit ${m.nameEn || m.nameAr}`) : undefined}>
              <span className="filter-model-name">
                {lang === 'ar' ? m.nameAr : m.nameEn || m.nameAr}
                {m.isActive ? null : <Badge>{tr('موقوف', 'Inactive')}</Badge>}
              </span>
              <ol className="filter-model-stages">
                {m.stages.map((s) => (
                  <li key={s.stageNo}>
                    <span className="stage-no">{s.stageNo}</span>
                    <span>{lang === 'ar' ? s.nameAr : s.nameEn || s.nameAr}</span>
                    <strong>{monthsLabel(s.intervalMonths, tr)}</strong>
                  </li>
                ))}
              </ol>
            </button>
          </Card>
        ))}
      </div>
      {editing ? (
        <FilterModelEditor model={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />
      ) : null}
    </div>
  );
}
