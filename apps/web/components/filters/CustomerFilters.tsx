'use client';

import React, { useState } from 'react';
import { useApp, useToast } from '@/components/Providers';
import { Alert, Badge, Button, Card, CardHead, DataTable, DateText, EmptyState, ErrorNote, Field, Input, Loading, Modal, Select, Textarea } from '@/components/ui';
import { patch, post } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { can, useArray, useMe } from '@/lib/hooks';
import { localDay } from '@/components/visit-plans/shared';
import { CustomerFilter, FilterModel, StageRow, monthsLabel, stageState } from './shared';

/** The filters installed at one customer and when each cartridge is due. */
export function CustomerFilters({ customerId }: { customerId: string }) {
  const { tr } = useApp();
  const me = useMe();
  const { data, error, loading, reload } = useArray<CustomerFilter>(`filters/customers/${customerId}`);
  const [adding, setAdding] = useState(false);
  const canCreate = can(me, 'filters:create');

  if (loading && !data) return <Loading />;
  const units = data ?? [];
  return (
    <div className="mt-16">
      <ErrorNote error={error} />
      <div className="filters-head">
        <p className="muted">{tr('موعد كل شمعة يُحسب من آخر تغيير لها، أو من يوم التركيب.', 'Each cartridge is due from its last change, or from the installation day.')}</p>
        {canCreate ? <Button icon="plus" onClick={() => setAdding(true)}>{tr('تسجيل فلتر', 'Add filter')}</Button> : null}
      </div>
      {units.length === 0 && !error ? (
        <Card>
          <EmptyState
            icon="layers"
            title={tr('لا توجد فلاتر مسجلة لهذا العميل', 'No filters recorded for this customer')}
            sub={canCreate ? tr('سجّل الفلتر المركب ويوم تركيبه لتظهر مواعيد تغيير الشمع.', 'Record the installed filter and its installation day to see when cartridges are due.') : undefined}
          />
        </Card>
      ) : null}
      {units.map((u) => <FilterCard key={u.id} unit={u} onChanged={reload} />)}
      {adding ? <AddFilterModal customerId={customerId} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); reload(); }} /> : null}
    </div>
  );
}

function FilterCard({ unit, onChanged }: { unit: CustomerFilter; onChanged: () => void }) {
  const { tr, lang } = useApp();
  const toast = useToast();
  const me = useMe();
  const canUpdate = can(me, 'filters:update');
  const [recording, setRecording] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [busy, setBusy] = useState(false);
  const name = (x: { nameAr: string; nameEn: string | null }) => (lang === 'ar' ? x.nameAr : x.nameEn || x.nameAr);
  const stageName = (n: number) => unit.stages.find((s) => s.stageNo === n);

  const setRemoved = async (removed: boolean) => {
    if (removed && !window.confirm(tr('إزالة هذا الفلتر من العميل؟ يبقى سجل التغييرات محفوظًا.', 'Remove this filter from the customer? Its change history is kept.'))) return;
    setBusy(true);
    try {
      await patch(`filters/units/${unit.id}`, { removed });
      toast.success(removed ? tr('تمت إزالة الفلتر', 'Filter removed') : tr('أُعيد تفعيل الفلتر', 'Filter reactivated'));
      onChanged();
    } catch (e) {
      toast.failure(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="filter-card">
      <CardHead
        title={<>{name(unit.model)} {unit.isActive ? null : <Badge>{tr('أُزيل', 'Removed')}</Badge>}</>}
        sub={[
          `${tr('تركيب', 'Installed')} ${formatDate(unit.installedAt)}`,
          unit.serialNo ? `${tr('رقم', 'Serial')} ${unit.serialNo}` : null,
          unit.removedAt ? `${tr('أُزيل في', 'Removed on')} ${formatDate(unit.removedAt)}` : null,
        ].filter(Boolean).join(' · ')}
      >
        {canUpdate && unit.isActive ? <Button icon="check" onClick={() => setRecording(true)}>{tr('تسجيل تغيير شمع', 'Record a change')}</Button> : null}
        {canUpdate ? (
          <Button variant={unit.isActive ? 'danger-ghost' : 'soft'} onClick={() => void setRemoved(unit.isActive)} loading={busy}>
            {unit.isActive ? tr('إزالة', 'Remove') : tr('إعادة تفعيل', 'Reactivate')}
          </Button>
        ) : null}
      </CardHead>
      {unit.note ? <p className="filter-note muted">{unit.note}</p> : null}
      <DataTable<StageRow>
        rows={unit.stages}
        rowKey={(s) => String(s.stageNo)}
        columns={[
          { key: 'no', header: tr('المرحلة', 'Stage'), width: '70px', render: (s) => <span className="stage-no">{s.stageNo}</span> },
          { key: 'name', header: tr('الشمعة', 'Cartridge'), render: (s) => name(s) },
          { key: 'every', header: tr('التغيير', 'Change'), render: (s) => monthsLabel(s.intervalMonths, tr) },
          { key: 'last', header: tr('آخر تغيير', 'Last change'), render: (s) => (s.lastChangedAt ? <DateText value={s.lastChangedAt} /> : <span className="muted">{tr('منذ التركيب', 'Since installation')}</span>) },
          { key: 'due', header: tr('الموعد القادم', 'Next change'), render: (s) => <DateText value={s.dueDate} /> },
          {
            key: 'state',
            header: tr('الحالة', 'Status'),
            render: (s) => {
              if (!unit.isActive) return '—';
              const st = stageState(s.state, tr);
              return <Badge tone={st.tone}>{st.label}</Badge>;
            },
          },
        ]}
      />
      {unit.history && unit.history.length ? (
        <div className="filter-history">
          <button type="button" className="link-btn" onClick={() => setShowHistory((v) => !v)} aria-expanded={showHistory}>
            {showHistory ? tr('إخفاء سجل التغييرات', 'Hide change history') : tr(`سجل التغييرات (${unit.history.length})`, `Change history (${unit.history.length})`)}
          </button>
          {showHistory ? (
            <ul className="filter-history-list">
              {unit.history.map((h) => (
                <li key={h.id}>
                  <DateText value={h.changedAt} /> · {tr('المرحلة', 'Stage')} {h.stageNo}
                  {stageName(h.stageNo) ? ` (${name(stageName(h.stageNo)!)})` : ''}
                  {h.representative ? ` · ${name(h.representative)}` : ''}
                  {h.note ? <span className="muted"> · {h.note}</span> : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {recording ? <RecordChangeModal unit={unit} onClose={() => setRecording(false)} onSaved={() => { setRecording(false); onChanged(); }} /> : null}
    </Card>
  );
}

function AddFilterModal({ customerId, onClose, onSaved }: { customerId: string; onClose: () => void; onSaved: () => void }) {
  const { tr, lang } = useApp();
  const toast = useToast();
  const models = useArray<FilterModel>('filters/models');
  const [modelId, setModelId] = useState('');
  const [installedAt, setInstalledAt] = useState(localDay());
  const [serialNo, setSerialNo] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const model = (models.data ?? []).find((m) => m.id === modelId);

  const save = async () => {
    if (!modelId) return setError(tr('اختر موديل الفلتر', 'Choose the filter model'));
    setBusy(true);
    setError(null);
    try {
      await post('filters/units', { customerId, filterModelId: modelId, installedAt, serialNo: serialNo || undefined, note: note || undefined });
      toast.success(tr('تم تسجيل الفلتر', 'Filter recorded'));
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={tr('تسجيل فلتر عند العميل', 'Record a customer filter')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>{tr('إلغاء', 'Cancel')}</Button>
          <Button icon="check" onClick={() => void save()} loading={busy}>{tr('حفظ', 'Save')}</Button>
        </>
      }
    >
      <ErrorNote error={error ?? models.error} />
      <div className="form-grid">
        <Field className="col-6" label={tr('موديل الفلتر', 'Filter model')}>
          <Select value={modelId} onChange={(e) => setModelId(e.target.value)} required>
            <option value="">{models.loading ? tr('جارٍ التحميل…', 'Loading…') : tr('اختر الموديل', 'Choose a model')}</option>
            {(models.data ?? []).map((m) => <option key={m.id} value={m.id}>{lang === 'ar' ? m.nameAr : m.nameEn || m.nameAr}</option>)}
          </Select>
        </Field>
        <Field className="col-6" label={tr('يوم التركيب', 'Installation day')}>
          <Input type="date" max={localDay()} value={installedAt} onChange={(e) => setInstalledAt(e.target.value)} required />
        </Field>
        <Field className="col-6" label={tr('الرقم التسلسلي (اختياري)', 'Serial number (optional)')}>
          <Input value={serialNo} maxLength={60} onChange={(e) => setSerialNo(e.target.value)} />
        </Field>
        <Field className="col-6" label={tr('ملاحظة (اختياري)', 'Note (optional)')}>
          <Input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder={tr('مثال: تحت حوض المطبخ', 'e.g. under the kitchen sink')} />
        </Field>
      </div>
      {model ? (
        <Alert tone="info">
          {model.stages.map((s) => `${s.stageNo}. ${lang === 'ar' ? s.nameAr : s.nameEn || s.nameAr}: ${monthsLabel(s.intervalMonths, tr)}`).join(' — ')}
        </Alert>
      ) : null}
    </Modal>
  );
}

function RecordChangeModal({ unit, onClose, onSaved }: { unit: CustomerFilter; onClose: () => void; onSaved: () => void }) {
  const { tr, lang } = useApp();
  const toast = useToast();
  const [changedAt, setChangedAt] = useState(localDay());
  // Stages already due are ticked by default.
  const [picked, setPicked] = useState<Set<number>>(() => new Set(unit.stages.filter((s) => s.state !== 'OK').map((s) => s.stageNo)));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toggle = (n: number) => setPicked((p) => { const next = new Set(p); if (next.has(n)) next.delete(n); else next.add(n); return next; });

  const save = async () => {
    if (picked.size === 0) return setError(tr('اختر الشمع الذي تم تغييره', 'Choose the cartridges that were changed'));
    setBusy(true);
    setError(null);
    try {
      await post(`filters/units/${unit.id}/changes`, { changedAt, stageNos: [...picked].sort((a, b) => a - b), note: note || undefined });
      toast.success(tr('تم تسجيل التغيير', 'Change recorded'));
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={tr('تسجيل تغيير شمع', 'Record a cartridge change')}
      subtitle={lang === 'ar' ? unit.model.nameAr : unit.model.nameEn || unit.model.nameAr}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>{tr('إلغاء', 'Cancel')}</Button>
          <Button icon="check" onClick={() => void save()} loading={busy}>{tr('حفظ', 'Save')}</Button>
        </>
      }
    >
      <ErrorNote error={error} />
      <div className="form-grid">
        <Field className="col-6" label={tr('يوم التغيير', 'Change day')}>
          <Input type="date" min={unit.installedAt} max={localDay()} value={changedAt} onChange={(e) => setChangedAt(e.target.value)} required />
        </Field>
      </div>
      <fieldset className="stage-picks">
        <legend>{tr('الشمع الذي تم تغييره', 'Cartridges changed')}</legend>
        {unit.stages.map((s) => {
          const st = stageState(s.state, tr);
          return (
            <label key={s.stageNo} className="stage-pick">
              <input type="checkbox" checked={picked.has(s.stageNo)} onChange={() => toggle(s.stageNo)} />
              <span className="stage-no">{s.stageNo}</span>
              <span className="stage-pick-name">{lang === 'ar' ? s.nameAr : s.nameEn || s.nameAr}</span>
              <Badge tone={st.tone}>{st.label} · <bdi>{formatDate(s.dueDate)}</bdi></Badge>
            </label>
          );
        })}
      </fieldset>
      <Field className="col-12" label={tr('ملاحظة (اختياري)', 'Note (optional)')}>
        <Textarea value={note} maxLength={500} rows={2} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Modal>
  );
}
