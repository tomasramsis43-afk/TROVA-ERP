'use client';

import React, { useState } from 'react';
import { useApp, useToast } from '@/components/Providers';
import { CustomerPicker, CustomerRef } from '@/components/crm/shared';
import { Alert, Button, Field, IconButton, Input, Modal, Select, Textarea } from '@/components/ui';
import { post, put } from '@/lib/api';
import { useArray } from '@/lib/hooks';
import { PURPOSES, PlanDetail, Purpose, RepRef, localDay, purposeLabel } from './shared';

interface Row { customer: CustomerRef; purpose: Purpose; timeWindow: string; note: string }

/** Creates a plan (date + representative + ordered stops) or edits the stops of an existing one. */
export function PlanEditor({ plan, onClose, onSaved }: { plan?: PlanDetail; onClose: () => void; onSaved: (p: PlanDetail) => void }) {
  const { tr } = useApp();
  const toast = useToast();
  const editing = Boolean(plan);
  const reps = useArray<RepRef>(editing ? null : 'visit-plans/representatives');
  const [planDate, setPlanDate] = useState(plan?.planDate ?? localDay());
  const [repId, setRepId] = useState(plan?.representative.id ?? '');
  const [notes, setNotes] = useState(plan?.notes ?? '');
  const [rows, setRows] = useState<Row[]>(
    () => plan?.items.map((i) => ({ customer: { id: i.customer.id, code: i.customer.code, nameAr: i.customer.nameAr, phone: i.customer.phone }, purpose: i.purpose, timeWindow: i.timeWindow ?? '', note: i.note ?? '' })) ?? [],
  );
  const [picked, setPicked] = useState<CustomerRef | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = () => {
    if (!picked) return;
    if (rows.some((r) => r.customer.id === picked.id)) {
      setError(tr('العميل موجود في الخطة بالفعل', 'This customer is already in the plan'));
      return;
    }
    setRows((rs) => [...rs, { customer: picked, purpose: 'MAINTENANCE', timeWindow: '', note: '' }]);
    setPicked(null);
    setError(null);
  };
  const update = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const move = (i: number, by: -1 | 1) => setRows((rs) => {
    const j = i + by;
    if (j < 0 || j >= rs.length) return rs;
    const next = [...rs];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });

  async function save(andSend: boolean) {
    if (!editing && !repId) return setError(tr('اختر المندوب', 'Choose the representative'));
    if (rows.length === 0) return setError(tr('أضف عميلًا واحدًا على الأقل', 'Add at least one customer'));
    setBusy(true);
    setError(null);
    const items = rows.map((r) => ({
      customerId: r.customer.id, purpose: r.purpose,
      ...(r.timeWindow.trim() ? { timeWindow: r.timeWindow.trim() } : {}),
      ...(r.note.trim() ? { note: r.note.trim() } : {}),
    }));
    try {
      let saved = plan
        ? await put<PlanDetail>(`visit-plans/${plan.id}`, { notes: notes.trim() || undefined, items })
        : await post<PlanDetail>('visit-plans', { planDate, representativeId: repId, notes: notes.trim() || undefined, items });
      if (andSend && saved.status === 'DRAFT') saved = await post<PlanDetail>(`visit-plans/${saved.id}/send`, {});
      toast.success(andSend ? tr('أُرسلت الخطة إلى هاتف المندوب', 'Plan sent to the representative’s phone') : tr('تم حفظ الخطة', 'Plan saved'));
      onSaved(saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const sent = plan?.status === 'SENT';
  return (
    <Modal
      open
      size="xl"
      onClose={onClose}
      title={editing ? tr('تعديل خطة الزيارات', 'Edit visit plan') : tr('خطة زيارات جديدة', 'New visit plan')}
      subtitle={editing ? `${plan!.representative.nameAr} · ${plan!.planDate}` : tr('رتّب العملاء بترتيب الزيارة ثم أرسلها إلى هاتف المندوب', 'Order the customers as they should be visited, then send it to the representative’s phone')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>{tr('إلغاء', 'Cancel')}</Button>
          {sent ? null : <Button variant="soft" onClick={() => void save(false)} loading={busy}>{tr('حفظ كمسودة', 'Save draft')}</Button>}
          <Button icon="send" onClick={() => void save(true)} loading={busy}>{sent ? tr('حفظ وتحديث الهاتف', 'Save and update phone') : tr('حفظ وإرسال للمندوب', 'Save and send')}</Button>
        </>
      }
    >
      {sent ? <Alert tone="info">{tr('الخطة مُرسلة بالفعل؛ التعديلات تصل للهاتف في المزامنة التالية.', 'This plan is already sent; changes reach the phone on its next sync.')}</Alert> : null}
      {editing ? null : (
        <div className="form-grid">
          <Field className="col-6" label={tr('يوم الزيارة', 'Visit day')}>
            <Input type="date" min={localDay()} value={planDate} onChange={(e) => setPlanDate(e.target.value)} required />
          </Field>
          <Field className="col-6" label={tr('المندوب / الفني', 'Representative / technician')}>
            <Select value={repId} onChange={(e) => setRepId(e.target.value)} required>
              <option value="">{reps.loading ? tr('جارٍ التحميل…', 'Loading…') : tr('اختر المندوب', 'Choose representative')}</option>
              {(reps.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.code} · {r.nameAr}</option>)}
            </Select>
          </Field>
        </div>
      )}
      <Field className="col-12" label={tr('تعليمات عامة للمندوب', 'Instructions for the representative')}>
        <Textarea rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>

      <Field className="col-12" label={tr('إضافة عميل للخطة', 'Add a customer to the plan')}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'start' }}>
          <div style={{ flex: 1 }}><CustomerPicker key={repId} value={picked} onChange={setPicked} representativeId={repId || undefined} /></div>
          <Button icon="plus" variant="soft" onClick={add} disabled={!picked}>{tr('إضافة', 'Add')}</Button>
        </div>
      </Field>

      {rows.length === 0 ? (
        <div className="muted" style={{ padding: '12px 0' }}>{tr('لم تتم إضافة عملاء بعد.', 'No customers added yet.')}</div>
      ) : (
        <ol className="plan-stops">
          {rows.map((r, i) => (
            <li key={r.customer.id} className="plan-stop">
              <span className="plan-stop-n" aria-hidden="true">{i + 1}</span>
              <div className="plan-stop-main">
                <strong>{r.customer.nameAr}</strong> <span className="muted">{r.customer.code}{r.customer.phone ? ` · ${r.customer.phone}` : ''}</span>
                <div className="plan-stop-fields">
                  <Select aria-label={tr('الغرض', 'Purpose')} value={r.purpose} onChange={(e) => update(i, { purpose: e.target.value as Purpose })}>
                    {Object.keys(PURPOSES).map((p) => <option key={p} value={p}>{purposeLabel(p, tr)}</option>)}
                  </Select>
                  <Input aria-label={tr('الموعد', 'Time window')} placeholder={tr('الموعد، مثل 10-12', 'Time, e.g. 10-12')} maxLength={40} value={r.timeWindow} onChange={(e) => update(i, { timeWindow: e.target.value })} />
                  <Input aria-label={tr('ملاحظة', 'Note')} placeholder={tr('ملاحظة للمندوب', 'Note for the representative')} maxLength={500} value={r.note} onChange={(e) => update(i, { note: e.target.value })} />
                </div>
              </div>
              <div className="plan-stop-actions">
                <IconButton icon="arrow-up" title={tr('لأعلى', 'Move up')} onClick={() => move(i, -1)} disabled={i === 0} />
                <IconButton icon="arrow-down" title={tr('لأسفل', 'Move down')} onClick={() => move(i, 1)} disabled={i === rows.length - 1} />
                <IconButton icon="trash" title={tr('حذف', 'Remove')} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} />
              </div>
            </li>
          ))}
        </ol>
      )}
      {error ? <Alert tone="error">{error}</Alert> : null}
    </Modal>
  );
}
