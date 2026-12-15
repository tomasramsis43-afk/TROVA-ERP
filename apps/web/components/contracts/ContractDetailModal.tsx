'use client';

import React, { useState } from 'react';
import { useApp, useToast } from '@/components/Providers';
import { Alert, Badge, Button, DataTable, DateText, ErrorNote, Field, Input, Loading, Modal, Money, Select, StatCard, Tabs } from '@/components/ui';
import { patch, post, uuid } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { can, useApi, useArray, useMe } from '@/lib/hooks';
import { localDay } from '@/components/visit-plans/shared';
import { TerminateModal } from './TerminateModal';
import { COMMISSION, ContractDetail, Installment, REFUND, UNPAID, Visit, contractStatus, installmentStatus, kindLabel, name } from './shared';

interface FinAccount { id: string; code: string; kind: string; nameAr: string; nameEn: string; isActive: boolean }
interface RepOption { id: string; code: string; nameAr: string; nameEn: string | null; financialAccountId: string | null }

/** One contract: its money, installment schedule, maintenance visits and the actions on them. */
export function ContractDetailModal({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { tr, lang } = useApp();
  const me = useMe();
  const { data: c, error, loading, setData } = useApi<ContractDetail>(`contracts/${id}`);
  const [tab, setTab] = useState<'installments' | 'visits'>('installments');
  const [action, setAction] = useState<null | 'collect' | 'respread' | 'terminate' | 'default' | { adjust: Installment } | { visit: Visit }>(null);
  const update = (next: ContractDetail) => { setData(next); setAction(null); onChanged(); };
  const open = c && (c.status === 'ACTIVE' || c.status === 'DEFAULTED');

  return (
    <Modal
      open
      size="xl"
      onClose={onClose}
      title={c ? `${tr('عقد', 'Contract')} #${c.number} · ${name(c.customer, lang)}` : tr('العقد', 'Contract')}
      subtitle={c ? `${kindLabel(c.kind, tr)} · ${formatDate(c.contractDate)} · ${tr(`${c.months} شهر`, `${c.months} months`)}` : undefined}
      footer={
        c ? (
          <>
            {open && can(me, 'contracts:terminate') ? <Button variant="danger-ghost" onClick={() => setAction('terminate')}>{tr('إنهاء العقد مبكرًا', 'End the contract early')}</Button> : null}
            {open && !c.termination && can(me, 'contracts:terminate') ? <Button variant="ghost" onClick={() => setAction('default')}>{c.status === 'DEFAULTED' ? tr('رجوع العقد لنشط', 'Mark as active again') : tr('تسجيل كمتعثر', 'Mark as defaulted')}</Button> : null}
            {open && can(me, 'contracts:adjust') ? <Button variant="soft" icon="calendar" onClick={() => setAction('respread')}>{tr('إعادة جدولة', 'Reschedule')}</Button> : null}
            {open && Number(c.unpaid) > 0 && can(me, 'contracts:collect') ? <Button icon="wallet" onClick={() => setAction('collect')}>{tr('تحصيل قسط', 'Collect a payment')}</Button> : null}
          </>
        ) : null
      }
    >
      <ErrorNote error={error} />
      {loading && !c ? <Loading /> : null}
      {c ? (
        <>
          <div className="contract-head">
            <Badge tone={contractStatus(c.status, tr).tone}>{contractStatus(c.status, tr).label}</Badge>
            <span className="muted">
              {c.originRepresentative
                ? tr(`عن طريق الفني ${name(c.originRepresentative, lang)}`, `Brought by ${name(c.originRepresentative, lang)}`)
                : tr('عن طريق الشركة', 'Through the company')}
              {Number(c.commissionAmount) > 0 ? ` · ${tr('عمولة', 'Commission')} ${c.commissionRate}% = ${c.commissionAmount}` : ''}
              {c.filter ? ` · ${name(c.filter.model, lang)}${c.filter.serialNo ? ` (${c.filter.serialNo})` : ''}` : ''}
            </span>
          </div>
          <div className="kpi-grid">
            <StatCard icon="file" label={tr('قيمة العقد', 'Contract value')} value={<Money value={c.totalValue} />} hint={<>{tr('المقدم', 'Down payment')} <Money value={c.downPayment} /></>} />
            <StatCard icon="check-circle" label={tr('المدفوع', 'Paid')} value={<Money value={c.paid} />} />
            <StatCard icon="wallet" label={tr('الباقي', 'Left to pay')} value={<Money value={c.unpaid} />} hint={c.nextDue ? `${tr('القسط القادم', 'Next')} ${formatDate(c.nextDue.dueDate)}` : undefined} />
            <StatCard icon="alert" label={tr('متأخر', 'Overdue')} value={<Money value={c.overdue} />} tone={Number(c.overdue) > 0 ? 'danger' : undefined} />
            {c.kind === 'MAINTENANCE' ? <StatCard icon="layers" label={tr('قيمة الزيارات المنفذة', 'Visits delivered')} value={<Money value={c.deliveredValue} />} /> : null}
          </div>
          {c.termination ? <TerminationSummary t={c.termination} /> : null}
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'installments', label: tr('الأقساط', 'Installments'), badge: c.installments.length },
              ...(c.kind === 'MAINTENANCE' ? [{ id: 'visits' as const, label: tr('زيارات الصيانة', 'Maintenance visits'), badge: c.visits.length }] : []),
            ]}
          />
          {tab === 'installments' ? (
            <DataTable<Installment>
              rows={c.installments}
              rowKey={(i) => i.id}
              empty={<div className="empty">{tr('تم الدفع كاملًا عند التوقيع', 'Paid in full at signing')}</div>}
              columns={[
                { key: 'seq', header: '#', width: '50px', render: (i) => i.sequence },
                { key: 'due', header: tr('الاستحقاق', 'Due'), render: (i) => <><DateText value={i.dueDate} />{i.isAdjusted ? <span className="muted"> · {tr('معدّل', 'changed')}</span> : null}</> },
                { key: 'amount', header: tr('القسط', 'Amount'), align: 'end', render: (i) => <Money value={i.amount} /> },
                { key: 'paid', header: tr('المدفوع', 'Paid'), align: 'end', render: (i) => <Money value={i.paidAmount} /> },
                { key: 'status', header: tr('الحالة', 'Status'), render: (i) => { const st = installmentStatus(i, tr); return <Badge tone={st.tone}>{st.label}</Badge>; } },
                {
                  key: 'act',
                  header: '',
                  render: (i) =>
                    open && can(me, 'contracts:adjust') && (i.status === 'PENDING' || i.status === 'PARTIAL') ? (
                      <Button size="sm" variant="ghost" icon="edit" onClick={() => setAction({ adjust: i })}>{tr('تعديل', 'Change')}</Button>
                    ) : null,
                },
              ]}
            />
          ) : (
            <DataTable<Visit>
              rows={c.visits}
              rowKey={(v) => v.id}
              columns={[
                { key: 'seq', header: '#', width: '50px', render: (v) => v.sequence },
                { key: 'date', header: tr('الموعد', 'Planned'), render: (v) => <DateText value={v.plannedDate} /> },
                { key: 'stages', header: tr('المراحل', 'Stages'), render: (v) => v.stageNos.join('، ') },
                { key: 'value', header: tr('قيمتها من العقد', 'Share of value'), align: 'end', render: (v) => <Money value={v.allocatedValue} /> },
                {
                  key: 'status',
                  header: tr('الحالة', 'Status'),
                  render: (v) =>
                    v.status === 'DONE' ? <Badge tone="ok">{tr('تمت', 'Done')} · {formatDate(v.doneAt)}</Badge>
                      : v.status === 'CANCELLED' ? <Badge>{tr('ملغاة', 'Cancelled')}</Badge>
                        : <Badge tone={v.overdue ? 'danger' : 'info'}>{v.overdue ? tr('متأخرة', 'Overdue') : tr('مخططة', 'Planned')}</Badge>,
                },
                {
                  key: 'act',
                  header: '',
                  render: (v) => (v.status === 'PLANNED' && c.status !== 'CANCELLED' && can(me, 'contracts:update') ? <Button size="sm" variant="soft" icon="check" onClick={() => setAction({ visit: v })}>{tr('تأكيد التنفيذ', 'Confirm done')}</Button> : null),
                },
              ]}
            />
          )}
          {action === 'collect' ? <CollectModal c={c} onClose={() => setAction(null)} onDone={update} /> : null}
          {action === 'respread' ? <RespreadModal c={c} onClose={() => setAction(null)} onDone={update} /> : null}
          {action === 'default' ? <DefaultModal c={c} onClose={() => setAction(null)} onDone={update} /> : null}
          {action === 'terminate' ? <TerminateModal c={c} onClose={() => setAction(null)} onDone={update} /> : null}
          {action && typeof action === 'object' && 'adjust' in action ? <AdjustModal inst={action.adjust} onClose={() => setAction(null)} onDone={update} /> : null}
          {action && typeof action === 'object' && 'visit' in action ? <VisitModal visit={action.visit} onClose={() => setAction(null)} onDone={update} /> : null}
        </>
      ) : null}
    </Modal>
  );
}

function TerminationSummary({ t }: { t: NonNullable<ContractDetail['termination']> }) {
  const { tr } = useApp();
  const l = (m: Record<string, [string, string]>, k: string) => (m[k] ? tr(m[k][0], m[k][1]) : k);
  return (
    <Alert tone="warn">
      {tr(`انتهى العقد مبكرًا في ${formatDate(t.terminationDate)}: ${t.reason}.`, `Ended early on ${formatDate(t.terminationDate)}: ${t.reason}.`)}{' '}
      {l(REFUND, t.refundPolicy)} ({tr('رُد', 'refunded')} {t.refundAmount}، {tr('خُصم', 'kept')} {t.deduction})
      {t.deviceReturned ? ` · ${tr('رجع الجهاز', 'device returned')}` : ''} · {tr('الباقي', 'Unpaid')}: {l(UNPAID, t.unpaidPolicy)} ({t.unpaidAmount})
      {Number(t.commissionReversed) > 0 ? <> · {tr('العمولة', 'Commission')}: {l(COMMISSION, t.commissionPolicy)} ({t.commissionReversed})</> : null}
    </Alert>
  );
}

export function useSave(onDone: (c: ContractDetail) => void) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<ContractDetail>, ok: string) => {
    setBusy(true);
    setError(null);
    try {
      const next = await fn();
      toast.success(ok);
      onDone(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

export function useMoneyAccounts() {
  const accounts = useArray<FinAccount>('financial-accounts');
  const reps = useApi<{ items: RepOption[] }>('representatives?pageSize=100');
  return { accounts: (accounts.data ?? []).filter((a) => a.isActive), reps: reps.data?.items ?? [] };
}

function CollectModal({ c, onClose, onDone }: { c: ContractDetail; onClose: () => void; onDone: (c: ContractDetail) => void }) {
  const { tr, lang } = useApp();
  const { accounts, reps } = useMoneyAccounts();
  const [key] = useState(uuid);
  const [amount, setAmount] = useState(c.nextDue?.amount ?? c.unpaid);
  const [date, setDate] = useState(localDay());
  const [by, setBy] = useState<'office' | 'tech'>('office');
  const [accountId, setAccountId] = useState('');
  const [repId, setRepId] = useState(c.originRepresentative?.id ?? '');
  const s = useSave(onDone);
  const rep = reps.find((r) => r.id === repId);
  const save = () => {
    const financialAccountId = by === 'tech' ? rep?.financialAccountId : accountId;
    if (!financialAccountId) {
      s.setError(by === 'tech' ? tr('اختر الفني', 'Choose the technician') : tr('اختر الخزينة أو البنك', 'Choose the cash box or bank'));
      return;
    }
    void s.run(
      () => post<ContractDetail>(`contracts/${c.id}/collect`, { idempotencyKey: key, date, amount, financialAccountId, representativeId: by === 'tech' ? repId : undefined }),
      tr('تم تسجيل التحصيل', 'Payment recorded'),
    );
  };
  return (
    <Modal open onClose={onClose} title={tr('تحصيل قسط', 'Collect a payment')} subtitle={`${tr('الباقي على العقد', 'Left on the contract')}: ${c.unpaid}`}
      footer={<><Button variant="ghost" onClick={onClose} disabled={s.busy}>{tr('إلغاء', 'Cancel')}</Button><Button icon="check" onClick={save} loading={s.busy}>{tr('تسجيل التحصيل', 'Record payment')}</Button></>}>
      <ErrorNote error={s.error} />
      <div className="form-grid">
        <Field className="col-6" label={tr('المبلغ', 'Amount')}><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field className="col-6" label={tr('التاريخ', 'Date')}><Input type="date" value={date} max={localDay()} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field className="col-6" label={tr('حصّله', 'Collected by')}>
          <Select value={by} onChange={(e) => setBy(e.target.value as 'office' | 'tech')}>
            <option value="office">{tr('المكتب', 'The office')}</option>
            <option value="tech">{tr('الفني (في عهدته)', 'A technician (into their custody)')}</option>
          </Select>
        </Field>
        {by === 'office' ? (
          <Field className="col-6" label={tr('دخل في', 'Into')}>
            <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              <option value="">{tr('اختر الخزينة أو البنك', 'Choose cash box or bank')}</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} · {lang === 'ar' ? a.nameAr : a.nameEn || a.nameAr}</option>)}
            </Select>
          </Field>
        ) : (
          <Field className="col-6" label={tr('الفني', 'Technician')}>
            <Select value={repId} onChange={(e) => setRepId(e.target.value)}>
              <option value="">{tr('اختر الفني', 'Choose technician')}</option>
              {reps.map((r) => <option key={r.id} value={r.id}>{r.code} · {name(r, lang)}</option>)}
            </Select>
          </Field>
        )}
      </div>
      <p className="muted">{tr('المبلغ يسدد أقدم قسط مستحق أولًا ثم ما بعده.', 'The amount settles the earliest installment first, then the next.')}</p>
    </Modal>
  );
}

function AdjustModal({ inst, onClose, onDone }: { inst: Installment; onClose: () => void; onDone: (c: ContractDetail) => void }) {
  const { tr } = useApp();
  const [dueDate, setDueDate] = useState(inst.dueDate);
  const [amount, setAmount] = useState(inst.amount);
  const [reason, setReason] = useState('');
  const s = useSave(onDone);
  const partial = inst.status === 'PARTIAL';
  const save = () => {
    if (reason.trim().length < 3) {
      s.setError(tr('اكتب سبب التعديل', 'Write the reason for the change'));
      return;
    }
    const body: Record<string, string> = { reason };
    if (dueDate !== inst.dueDate) body.dueDate = dueDate;
    if (!partial && amount !== inst.amount) body.amount = amount;
    void s.run(() => patch<ContractDetail>(`contracts/installments/${inst.id}`, body), tr('تم تعديل القسط', 'Installment changed'));
  };
  return (
    <Modal open onClose={onClose} title={tr(`تعديل القسط ${inst.sequence}`, `Change installment ${inst.sequence}`)}
      footer={<><Button variant="ghost" onClick={onClose} disabled={s.busy}>{tr('إلغاء', 'Cancel')}</Button><Button icon="check" onClick={save} loading={s.busy}>{tr('حفظ', 'Save')}</Button></>}>
      <ErrorNote error={s.error} />
      <div className="form-grid">
        <Field className="col-6" label={tr('تاريخ الاستحقاق', 'Due date')}><Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
        <Field className="col-6" label={tr('قيمة القسط', 'Amount')}><Input inputMode="decimal" value={amount} disabled={partial} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field className="col-12" label={tr('السبب', 'Reason')}><Input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} /></Field>
      </div>
      <p className="muted">{partial ? tr('القسط مدفوع جزئيًا: يمكن تغيير تاريخه فقط.', 'Part paid: only its date can change.') : tr('فرق المبلغ يتوزع على الأقساط اللي بعده عشان الإجمالي ما يتغيرش.', 'The difference is spread over the later installments so the total stays the same.')}</p>
    </Modal>
  );
}

function DefaultModal({ c, onClose, onDone }: { c: ContractDetail; onClose: () => void; onDone: (c: ContractDetail) => void }) {
  const { tr } = useApp();
  const defaulted = c.status !== 'DEFAULTED';
  const [reason, setReason] = useState('');
  const s = useSave(onDone);
  const save = () => {
    if (reason.trim().length < 3) {
      s.setError(tr('اكتب السبب', 'Write the reason'));
      return;
    }
    void s.run(() => post<ContractDetail>(`contracts/${c.id}/default`, { defaulted, reason }), defaulted ? tr('تم تسجيل العقد كمتعثر', 'Marked as defaulted') : tr('رجع العقد نشط', 'Marked as active'));
  };
  return (
    <Modal open onClose={onClose} title={defaulted ? tr('تسجيل العقد كمتعثر', 'Mark the contract as defaulted') : tr('رجوع العقد لنشط', 'Mark the contract as active again')}
      footer={<><Button variant="ghost" onClick={onClose} disabled={s.busy}>{tr('إلغاء', 'Cancel')}</Button><Button icon="check" variant={defaulted ? 'danger' : 'primary'} onClick={save} loading={s.busy}>{defaulted ? tr('تسجيل كمتعثر', 'Mark as defaulted') : tr('رجوع لنشط', 'Mark as active')}</Button></>}>
      <ErrorNote error={s.error} />
      <div className="form-grid">
        <Field className="col-12" label={tr('السبب', 'Reason')}><Input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} /></Field>
      </div>
      <p className="muted">{tr('الحالة بس هي اللي بتتغير: الأقساط والقيود زي ما هي، والتحصيل مستمر عادي.', 'Only the status changes: installments and entries stay as they are, and collection continues.')}</p>
    </Modal>
  );
}

function RespreadModal({ c, onClose, onDone }: { c: ContractDetail; onClose: () => void; onDone: (c: ContractDetail) => void }) {
  const { tr } = useApp();
  const left = c.installments.filter((i) => i.status === 'PENDING' || i.status === 'PARTIAL').length;
  const [months, setMonths] = useState(String(Math.max(1, left)));
  const [first, setFirst] = useState(c.nextDue?.dueDate ?? localDay(30));
  const [reason, setReason] = useState('');
  const s = useSave(onDone);
  const per = Number(months) > 0 ? (Number(c.unpaid) / Number(months)).toFixed(2) : '—';
  const save = () => {
    if (reason.trim().length < 3) {
      s.setError(tr('اكتب سبب إعادة الجدولة', 'Write the reason'));
      return;
    }
    void s.run(() => post<ContractDetail>(`contracts/${c.id}/respread`, { months: Number(months), firstDueDate: first, reason }), tr('تمت إعادة الجدولة', 'Rescheduled'));
  };
  return (
    <Modal open onClose={onClose} title={tr('إعادة جدولة الباقي', 'Reschedule what is left')} subtitle={`${tr('الباقي', 'Left')}: ${c.unpaid}`}
      footer={<><Button variant="ghost" onClick={onClose} disabled={s.busy}>{tr('إلغاء', 'Cancel')}</Button><Button icon="check" onClick={save} loading={s.busy}>{tr('إعادة الجدولة', 'Reschedule')}</Button></>}>
      <ErrorNote error={s.error} />
      <div className="form-grid">
        <Field className="col-6" label={tr('عدد الشهور', 'Months')}><Input type="number" min={1} max={120} value={months} onChange={(e) => setMonths(e.target.value)} /></Field>
        <Field className="col-6" label={tr('أول قسط', 'First installment')}><Input type="date" value={first} onChange={(e) => setFirst(e.target.value)} /></Field>
        <Field className="col-12" label={tr('السبب', 'Reason')}><Input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} /></Field>
      </div>
      <p className="muted">{tr(`القسط الشهري حوالي ${per}. المدفوع لا يتغير.`, `About ${per} a month. What was paid does not change.`)}</p>
    </Modal>
  );
}

function VisitModal({ visit, onClose, onDone }: { visit: Visit; onClose: () => void; onDone: (c: ContractDetail) => void }) {
  const { tr, lang } = useApp();
  const { reps } = useMoneyAccounts();
  const [doneAt, setDoneAt] = useState(localDay());
  const [repId, setRepId] = useState('');
  // '' = the technician's van (when one is chosen), 'none' = no stock moves, else a warehouse the office picks.
  const [source, setSource] = useState('');
  const wh = useApi<{ items?: { id: string; nameAr: string; nameEn: string | null }[] } | { id: string; nameAr: string; nameEn: string | null }[]>('warehouses').data;
  const warehouses = Array.isArray(wh) ? wh : wh?.items ?? [];
  const s = useSave(onDone);
  const save = () => void s.run(
    () => post<ContractDetail>(`contracts/visits/${visit.id}/complete`, {
      doneAt,
      representativeId: repId || undefined,
      ...(source && source !== 'none' ? { warehouseId: source } : {}),
      ...(source === 'none' ? { skipStock: true } : {}),
    }),
    tr('تم تأكيد الزيارة', 'Visit confirmed'),
  );
  return (
    <Modal open onClose={onClose} title={tr(`تأكيد زيارة الصيانة ${visit.sequence}`, `Confirm maintenance visit ${visit.sequence}`)}
      footer={<><Button variant="ghost" onClick={onClose} disabled={s.busy}>{tr('إلغاء', 'Cancel')}</Button><Button icon="check" onClick={save} loading={s.busy}>{tr('تأكيد', 'Confirm')}</Button></>}>
      <ErrorNote error={s.error} />
      <div className="form-grid">
        <Field className="col-6" label={tr('يوم التنفيذ', 'Done on')}><Input type="date" max={localDay()} value={doneAt} onChange={(e) => setDoneAt(e.target.value)} /></Field>
        <Field className="col-6" label={tr('الفني (اختياري)', 'Technician (optional)')}>
          <Select value={repId} onChange={(e) => setRepId(e.target.value)}>
            <option value="">—</option>
            {reps.map((r) => <option key={r.id} value={r.id}>{r.code} · {name(r, lang)}</option>)}
          </Select>
        </Field>
        <Field className="col-12" label={tr('صرف الشمع من', 'Take the cartridges from')}>
          <Select value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="">{repId ? tr('عربية الفني', "The technician's van") : tr('لا يُصرف شيء', 'Nothing is issued')}</option>
            {warehouses.map((w) => <option key={w.id} value={w.id}>{name(w, lang)}</option>)}
            {repId ? <option value="none">{tr('لا يُصرف شيء (صُرف من قبل)', 'Nothing (already issued)')}</option> : null}
          </Select>
        </Field>
      </div>
      <p className="muted">{tr(`سيتم تسجيل تغيير المراحل ${visit.stageNos.join('، ')} في ملف الفلتر، وتتحول قيمة الزيارة (${visit.allocatedValue}) من إيراد مؤجل إلى مبيعات.`, `Stages ${visit.stageNos.join(', ')} are recorded as changed on the filter, and the visit's value (${visit.allocatedValue}) moves from deferred revenue to sales.`)}</p>
      <p className="muted">{tr('الشمع المربوط بأصناف في موديل الفلتر يُصرف بالتكلفة: شمعة لكل مرحلة.', 'Stages linked to catalogue products issue one cartridge each, at cost.')}</p>
    </Modal>
  );
}
