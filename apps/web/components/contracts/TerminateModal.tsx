'use client';

import React, { useEffect, useState } from 'react';
import { useApp } from '@/components/Providers';
import { Button, ErrorNote, Field, Input, Modal, Money, Select } from '@/components/ui';
import { post } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { localDay } from '@/components/visit-plans/shared';
import { ContractDetail, COMMISSION, REFUND, UNPAID } from './shared';
import { useMoneyAccounts, useSave } from './ContractDetailModal';

interface Preview {
  total: string; delivered: string; feePercent: string; commission: string;
  refundPolicy: string; deviceReturned: boolean; unpaidPolicy: string; commissionPolicy: string;
  paid: string; suggestedDeduction: string; deduction: string; refund: string; kept: string;
  unpaid: string; cancelled: string; keptAsDebt: string; writtenOff: string; commissionReversed: string;
}
interface Warehouse { id: string; nameAr: string; nameEn: string | null }

/**
 * Early termination. Opens on the usual options (the server's defaults for this kind of contract) and
 * recomputes the numbers on every change, so the owner sees what is refunded, cancelled and reversed before confirming.
 */
export function TerminateModal({ c, onClose, onDone }: { c: ContractDetail; onClose: () => void; onDone: (c: ContractDetail) => void }) {
  const { tr, lang } = useApp();
  const { accounts } = useMoneyAccounts();
  const [opts, setOpts] = useState<{ refundPolicy?: string; deviceReturned?: boolean; unpaidPolicy?: string; commissionPolicy?: string; deduction?: string }>({});
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [date, setDate] = useState(localDay());
  const [reason, setReason] = useState('');
  const [refundAccountId, setRefundAccountId] = useState('');
  const [returnWarehouseId, setReturnWarehouseId] = useState('');
  const s = useSave(onDone);
  const device = c.kind === 'DEVICE_SALE';

  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      post<Preview>(`contracts/${c.id}/terminate/preview`, { ...opts, terminationDate: date })
        .then((p) => { if (live) { setPreview(p); setPreviewError(null); } })
        .catch((e: unknown) => { if (live) setPreviewError(e instanceof Error ? e.message : String(e)); });
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [c.id, opts, date]);

  const wh = useApi<{ items?: Warehouse[] } | Warehouse[]>(device ? 'warehouses' : null).data;
  const warehouses = Array.isArray(wh) ? wh : wh?.items ?? [];

  const set = (patch: typeof opts) => setOpts((o) => ({ ...o, ...patch }));
  const p = preview;
  const needsAccount = p ? Number(p.refund) > 0 : false;

  const save = () => {
    if (!p) return;
    if (reason.trim().length < 3) { s.setError(tr('اكتب سبب الإنهاء', 'Write the reason')); return; }
    if (needsAccount && !refundAccountId) { s.setError(tr('اختر الخزينة اللي هيترد منها المبلغ', 'Choose where the refund is paid from')); return; }
    void s.run(
      () => post<ContractDetail>(`contracts/${c.id}/terminate`, {
        terminationDate: date,
        refundPolicy: p.refundPolicy,
        deviceReturned: p.deviceReturned,
        unpaidPolicy: p.unpaidPolicy,
        commissionPolicy: p.commissionPolicy,
        deduction: p.refundPolicy === 'PARTIAL' ? p.deduction : undefined,
        refundAccountId: needsAccount ? refundAccountId : undefined,
        returnWarehouseId: p.deviceReturned && returnWarehouseId ? returnWarehouseId : undefined,
        reason,
      }),
      tr('تم إنهاء العقد', 'Contract ended'),
    );
  };

  const opt = (m: Record<string, [string, string]>, keys: string[]) => keys.map((k) => <option key={k} value={k}>{tr(m[k][0], m[k][1])}</option>);

  return (
    <Modal open size="lg" onClose={onClose} title={tr(`إنهاء العقد #${c.number} مبكرًا`, `End contract #${c.number} early`)}
      subtitle={tr('الاختيارات المعتادة محددة مسبقًا، ويمكنك تغييرها.', 'The usual options are already selected; you can change them.')}
      footer={<><Button variant="ghost" onClick={onClose} disabled={s.busy}>{tr('رجوع', 'Back')}</Button><Button variant="danger" icon="check" onClick={save} loading={s.busy} disabled={!p}>{tr('تأكيد الإنهاء', 'Confirm and end')}</Button></>}>
      <ErrorNote error={s.error ?? previewError} />
      <div className="form-grid">
        <Field className="col-6" label={tr('تاريخ الإنهاء', 'Ending date')}><Input type="date" max={localDay()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        {device ? (
          <Field className="col-6" label={tr('الجهاز', 'The device')}>
            <Select value={String(p?.deviceReturned ?? true)} onChange={(e) => setOpts({ deviceReturned: e.target.value === 'true' })}>
              <option value="true">{tr('رجع للشركة', 'Comes back to the company')}</option>
              <option value="false">{tr('يفضل مع العميل', 'Stays with the customer')}</option>
            </Select>
          </Field>
        ) : <div className="col-6" />}
        <Field className="col-6" label={tr('المدفوع', 'What was paid')}>
          <Select value={p?.refundPolicy ?? ''} onChange={(e) => set({ refundPolicy: e.target.value, deduction: undefined })}>{opt(REFUND, ['PARTIAL', 'FULL', 'NONE'])}</Select>
        </Field>
        <Field className="col-6" label={tr('المبلغ المخصوم', 'Amount kept')} hint={p ? tr(`المقترح ${p.suggestedDeduction} (${device ? '' : `زيارات منفذة ${p.delivered} + `}رسوم ${p.feePercent}%)`, `Suggested ${p.suggestedDeduction} (${device ? '' : `visits done ${p.delivered} + `}fee ${p.feePercent}%)`) : undefined}>
          <Input inputMode="decimal" disabled={p?.refundPolicy !== 'PARTIAL'} value={opts.deduction ?? p?.deduction ?? ''} onChange={(e) => set({ deduction: e.target.value })} />
        </Field>
        <Field className="col-6" label={tr('الأقساط الباقية', 'Unpaid installments')}>
          <Select value={p?.unpaidPolicy ?? ''} onChange={(e) => set({ unpaidPolicy: e.target.value })}>{opt(UNPAID, !device ? ['CANCEL', 'KEEP_AS_DEBT'] : p?.deviceReturned ? ['CANCEL'] : ['KEEP_AS_DEBT', 'CANCEL', 'WRITE_OFF'])}</Select>
        </Field>
        <Field className="col-6" label={tr('عمولة الفني', "Technician's commission")}>
          <Select value={p?.commissionPolicy ?? ''} onChange={(e) => set({ commissionPolicy: e.target.value })} disabled={Number(c.commissionAmount) === 0}>{opt(COMMISSION, ['REVERSE_PROPORTIONAL', 'REVERSE_FULL', 'KEEP'])}</Select>
        </Field>
        {needsAccount ? (
          <Field className="col-6" label={tr('يُرد من', 'Refund paid from')}>
            <Select value={refundAccountId} onChange={(e) => setRefundAccountId(e.target.value)}>
              <option value="">{tr('اختر الخزينة أو البنك', 'Choose cash box or bank')}</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} · {lang === 'ar' ? a.nameAr : a.nameEn || a.nameAr}</option>)}
            </Select>
          </Field>
        ) : null}
        {device && p?.deviceReturned ? (
          <Field className="col-6" label={tr('يرجع إلى مخزن', 'Returns to warehouse')}>
            <Select value={returnWarehouseId} onChange={(e) => setReturnWarehouseId(e.target.value)}>
              <option value="">{tr('نفس مخزن البيع', 'The warehouse it was sold from')}</option>
              {warehouses.map((w) => <option key={w.id} value={w.id}>{lang === 'ar' ? w.nameAr : w.nameEn || w.nameAr}</option>)}
            </Select>
          </Field>
        ) : null}
        <Field className="col-12" label={tr('سبب الإنهاء', 'Reason')}><Input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} /></Field>
      </div>
      {p ? (
        <dl className="term-sum">
          <div><dt>{tr('دفع العميل', 'Customer paid')}</dt><dd><Money value={p.paid} /></dd></div>
          <div><dt>{tr('يُرد له', 'Refunded')}</dt><dd><Money value={p.refund} bold /></dd></div>
          <div><dt>{tr('تحتفظ به الشركة', 'Company keeps')}</dt><dd><Money value={p.kept} /></dd></div>
          <div><dt>{tr('الأقساط الباقية', 'Unpaid')}</dt><dd><Money value={p.unpaid} /></dd></div>
          {Number(p.cancelled) > 0 ? <div><dt>{tr('تُلغى', 'Cancelled')}</dt><dd><Money value={p.cancelled} /></dd></div> : null}
          {Number(p.keptAsDebt) > 0 ? <div><dt>{tr('تبقى دين', 'Stays owed')}</dt><dd><Money value={p.keptAsDebt} /></dd></div> : null}
          {Number(p.writtenOff) > 0 ? <div><dt>{tr('دين معدوم', 'Written off')}</dt><dd><Money value={p.writtenOff} /></dd></div> : null}
          {Number(p.commission) > 0 ? <div><dt>{tr('يُخصم من عمولة الفني', 'Taken back from commission')}</dt><dd><Money value={p.commissionReversed} /> / {p.commission}</dd></div> : null}
        </dl>
      ) : null}
    </Modal>
  );
}
