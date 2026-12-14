'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useApp, useToast } from '@/components/Providers';
import { Badge, Button, Card, DataTable, DateText, EmptyState, ErrorNote, Field, IconButton, Input, Loading, Modal, Money, Pagination, Select, Textarea } from '@/components/ui';
import { useApi, usePaged } from '@/lib/hooks';
import { post, uuid } from '@/lib/api';
import { queryString, today } from '@/lib/format';
import type { FinAcc, Voucher } from './types';

function VoucherForm({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const { tr, lang } = useApp();
  const toast = useToast();
  const accounts = useApi<FinAcc[]>('financial-accounts');
  const customers = useApi<{ items: { id: string; code: string; nameAr: string }[] }>('customers?pageSize=100');
  const suppliers = useApi<{ items: { id: string; code: string; nameAr: string }[] }>('suppliers?pageSize=100');
  const [type, setType] = useState<'RECEIPT' | 'PAYMENT' | 'TRANSFER'>('RECEIPT');
  const [date, setDate] = useState(today());
  const [amount, setAmount] = useState('');
  const [financialAccountId, setFinancialAccountId] = useState('');
  const [toFinancialAccountId, setToFinancialAccountId] = useState('');
  const [partyType, setPartyType] = useState<'' | 'CUSTOMER' | 'SUPPLIER'>('');
  const [partyId, setPartyId] = useState('');
  const [counterAccountId, setCounterAccountId] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setType('RECEIPT'); setDate(today()); setAmount(''); setFinancialAccountId(''); setToFinancialAccountId('');
    setPartyType(''); setPartyId(''); setCounterAccountId(''); setDescription(''); setError(null);
  }, [open]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const payload: Record<string, unknown> = {
        idempotencyKey: uuid(),
        type,
        date,
        amount,
        financialAccountId,
        description,
      };
      if (type === 'TRANSFER' && toFinancialAccountId) payload.toFinancialAccountId = toFinancialAccountId;
      if (partyType) { payload.partyType = partyType; if (partyId) payload.partyId = partyId; }
      if (counterAccountId) payload.counterAccountId = counterAccountId;
      const res = await post<{ pendingApproval?: boolean }>('treasury/vouchers', payload);
      if (res?.pendingApproval) {
        toast.success(tr('المبلغ يتجاوز حد الاعتماد: أُرسل الطلب للموافقة ولم يُنفَّذ السند بعد', 'Amount is above the approval limit: sent for approval, the voucher is not posted yet'));
      } else {
        toast.success(tr('تم حفظ السند', 'Voucher saved'));
      }
      onSaved();
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  const partyOptions = partyType === 'CUSTOMER' ? (customers.data?.items ?? []) : partyType === 'SUPPLIER' ? (suppliers.data?.items ?? []) : [];

  return (
    <Modal open={open} onClose={onClose} title={tr('سند قبض / صرف / تحويل', 'Receipt / payment / transfer voucher')} size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" form="v-form" loading={busy} icon="save">{tr('حفظ', 'Save')}</Button>
        </>
      }
    >
      <form id="v-form" onSubmit={submit}>
        <div className="form-grid">
          <Field label={tr('النوع', 'Type')} required className="col-4">
            <Select value={type} onChange={(e) => setType(e.target.value as 'RECEIPT' | 'PAYMENT' | 'TRANSFER')}>
              <option value="RECEIPT">{tr('قبض', 'Receipt')}</option>
              <option value="PAYMENT">{tr('صرف', 'Payment')}</option>
              <option value="TRANSFER">{tr('تحويل', 'Transfer')}</option>
            </Select>
          </Field>
          <Field label={tr('التاريخ', 'Date')} required className="col-4"><Input type="date" value={date} required dir="ltr" onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label={tr('المبلغ', 'Amount')} required className="col-4"><Input type="number" min="0.01" step="0.01" dir="ltr" value={amount} required onChange={(e) => setAmount(e.target.value)} /></Field>
          <Field label={type === 'RECEIPT' ? tr('إلى حساب', 'Into account') : tr('من حساب', 'From account')} required className="col-6">
            <Select value={financialAccountId} required onChange={(e) => setFinancialAccountId(e.target.value)}>
              <option value="">—</option>
              {(accounts.data ?? []).map((a) => <option key={a.id} value={a.id}>{a.code} · {lang === 'ar' ? a.nameAr : a.nameEn}</option>)}
            </Select>
          </Field>
          {type === 'TRANSFER' ? (
            <Field label={tr('إلى حساب', 'To account')} required className="col-6">
              <Select value={toFinancialAccountId} required onChange={(e) => setToFinancialAccountId(e.target.value)}>
                <option value="">—</option>
                {(accounts.data ?? []).filter((a) => a.id !== financialAccountId).map((a) => <option key={a.id} value={a.id}>{a.code} · {lang === 'ar' ? a.nameAr : a.nameEn}</option>)}
              </Select>
            </Field>
          ) : null}
          <Field label={tr('نوع الطرف', 'Party type')} className="col-4">
            <Select value={partyType} onChange={(e) => { setPartyType(e.target.value as '' | 'CUSTOMER' | 'SUPPLIER'); setPartyId(''); }}>
              <option value="">—</option>
              <option value="CUSTOMER">{tr('عميل', 'Customer')}</option>
              <option value="SUPPLIER">{tr('مورد', 'Supplier')}</option>
            </Select>
          </Field>
          {partyType ? (
            <Field label={tr('الطرف', 'Party')} className="col-8">
              <Select value={partyId} onChange={(e) => setPartyId(e.target.value)}>
                <option value="">—</option>
                {partyOptions.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.nameAr}</option>)}
              </Select>
            </Field>
          ) : null}
          <Field label={tr('البيان', 'Description')} required className="col-12">
            <Textarea value={description} required onChange={(e) => setDescription(e.target.value)} placeholder={tr('سبب السند…', 'Voucher reason…')} />
          </Field>
        </div>
        <ErrorNote error={error} />
      </form>
    </Modal>
  );
}

function CancelVoucherModal({ voucher, onClose, onDone }: { voucher: Voucher | null; onClose: () => void; onDone: () => void }) {
  const { tr } = useApp();
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setReason(''), [voucher]);
  if (!voucher) return null;
  async function submit() {
    setBusy(true); setError(null);
    try {
      await post(`treasury/vouchers/${voucher!.id}/cancel`, { reason });
      toast.success(tr('تم إلغاء السند', 'Voucher cancelled'));
      onDone();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title={`${tr('إلغاء سند', 'Cancel voucher')} #${voucher.number}`} footer={
      <>
        <Button variant="ghost" onClick={onClose}>{tr('تراجع', 'Back')}</Button>
        <Button variant="danger" loading={busy} disabled={reason.trim().length < 3} onClick={submit}>{tr('تأكيد', 'Confirm')}</Button>
      </>
    }>
      <Field label={tr('السبب', 'Reason')} required><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      <ErrorNote error={error} />
    </Modal>
  );
}

/* ---------------- vouchers ---------------- */

export function VouchersTab() {
  const { tr, lang } = useApp();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [creating, setCreating] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<Voucher | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const path = useMemo(() => `treasury/vouchers${queryString({ page, pageSize, type, status, from, to })}`, [page, pageSize, type, status, from, to]);
  const { data, error, loading, reload } = usePaged<Voucher>(path);
  useEffect(() => { if (refreshKey) reload(); }, [refreshKey]); // eslint-disable-line

  return (
    <>
      <div className="page-actions" style={{ marginBottom: 12, justifyContent: 'flex-end' }}>
        <Button icon="receipt" onClick={() => setCreating(true)}>{tr('سند جديد', 'New voucher')}</Button>
      </div>
      <Card>
        <div className="toolbar" style={{ padding: '12px 16px 0' }}>
          <Select value={type} onChange={(e) => setType(e.target.value)} style={{ width: 'auto', minWidth: 130 }}>
            <option value="">{tr('كل الأنواع', 'All types')}</option>
            <option value="RECEIPT">{tr('قبض', 'Receipt')}</option>
            <option value="PAYMENT">{tr('صرف', 'Payment')}</option>
            <option value="TRANSFER">{tr('تحويل', 'Transfer')}</option>
          </Select>
          <Select value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: 'auto', minWidth: 130 }}>
            <option value="">{tr('كل الحالات', 'All statuses')}</option>
            <option value="POSTED">{tr('مرحّل', 'Posted')}</option>
            <option value="CANCELLED">{tr('ملغي', 'Cancelled')}</option>
          </Select>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: 150 }} dir="ltr" />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 150 }} dir="ltr" />
        </div>
        <ErrorNote error={error} />
        {loading && !data ? <Loading /> : null}
        {data ? (
          <>
            <DataTable<Voucher>
              rows={data.items}
              rowKey={(r) => r.id}
              columns={[
                { key: 'no', header: tr('الرقم', 'No.'), width: '90px', render: (r) => <span className="mono fw-600">#{r.number}</span> },
                { key: 'date', header: tr('التاريخ', 'Date'), render: (r) => <DateText value={r.date} />, width: '105px' },
                { key: 'type', header: tr('النوع', 'Type'), render: (r) => <Badge tone={r.type === 'RECEIPT' ? 'ok' : r.type === 'PAYMENT' ? 'warn' : 'info'}>{r.type === 'RECEIPT' ? tr('قبض', 'Receipt') : r.type === 'PAYMENT' ? tr('صرف', 'Payment') : tr('تحويل', 'Transfer')}</Badge> },
                { key: 'desc', header: tr('البيان', 'Description'), render: (r) => r.description },
                { key: 'amount', header: tr('المبلغ', 'Amount'), align: 'end', render: (r) => <Money value={r.amount} bold /> },
                { key: 'status', header: tr('الحالة', 'Status'), align: 'center', render: (r) => (r.status === 'POSTED' ? <Badge tone="ok">{tr('مرحّل', 'Posted')}</Badge> : <Badge tone="danger">{tr('ملغي', 'Cancelled')}</Badge>) },
                {
                  key: 'actions',
                  header: '',
                  align: 'end',
                  width: '1%',
                  render: (r) => r.status === 'POSTED' ? <IconButton icon="x" danger title={tr('إلغاء', 'Cancel')} onClick={() => setCancelTarget(r)} /> : null,
                },
              ]}
              empty={<EmptyState title={tr('لا توجد سندات', 'No vouchers')} />}
            />
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} />
          </>
        ) : null}
      </Card>

      <VoucherForm open={creating} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); setRefreshKey((n) => n + 1); }} />
      <CancelVoucherModal voucher={cancelTarget} onClose={() => setCancelTarget(null)} onDone={() => { setCancelTarget(null); setRefreshKey((n) => n + 1); }} />
    </>
  );
}
