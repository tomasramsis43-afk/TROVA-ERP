'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useApp, useToast } from '@/components/Providers';
import { Badge, Button, Card, DataTable, DateText, EmptyState, ErrorNote, Field, IconButton, Input, Loading, Modal, Money, Pagination, Select, Textarea } from '@/components/ui';
import { useApi, usePaged } from '@/lib/hooks';
import { post, uuid } from '@/lib/api';
import { queryString, today } from '@/lib/format';
import type { FinAcc, Cheque } from './types';

function IncomingChequeForm({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const { tr } = useApp();
  const toast = useToast();
  const customers = useApi<{ items: { id: string; code: string; nameAr: string }[] }>('customers?pageSize=100');
  const [f, setF] = useState({ chequeNumber: '', bankName: '', receivedDate: today(), dueDate: today(), amount: '', customerId: '', note: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (open) setF({ chequeNumber: '', bankName: '', receivedDate: today(), dueDate: today(), amount: '', customerId: '', note: '' }); }, [open]);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const payload: Record<string, unknown> = { idempotencyKey: uuid(), chequeNumber: f.chequeNumber, bankName: f.bankName, receivedDate: f.receivedDate, dueDate: f.dueDate, amount: f.amount, customerId: f.customerId };
      if (f.note) payload.note = f.note;
      await post('treasury/cheques/incoming', payload);
      toast.success(tr('تم استلام الشيك', 'Cheque received'));
      onSaved();
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  return (
    <Modal open={open} onClose={onClose} title={tr('استلام شيك وارد', 'Receive incoming cheque')} size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button><Button type="submit" form="ic-form" loading={busy} icon="save">{tr('حفظ', 'Save')}</Button></>}>
      <form id="ic-form" onSubmit={submit}>
        <div className="form-grid">
          <Field label={tr('رقم الشيك', 'Cheque number')} required className="col-4"><Input value={f.chequeNumber} required onChange={(e) => setF({ ...f, chequeNumber: e.target.value })} dir="ltr" /></Field>
          <Field label={tr('البنك', 'Bank')} required className="col-4"><Input value={f.bankName} required onChange={(e) => setF({ ...f, bankName: e.target.value })} /></Field>
          <Field label={tr('العميل', 'Customer')} required className="col-4">
            <Select value={f.customerId} required onChange={(e) => setF({ ...f, customerId: e.target.value })}>
              <option value="">—</option>
              {(customers.data?.items ?? []).map((c) => <option key={c.id} value={c.id}>{c.code} · {c.nameAr}</option>)}
            </Select>
          </Field>
          <Field label={tr('تاريخ الاستلام', 'Received date')} required className="col-4"><Input type="date" dir="ltr" value={f.receivedDate} required onChange={(e) => setF({ ...f, receivedDate: e.target.value })} /></Field>
          <Field label={tr('تاريخ الاستحقاق', 'Due date')} required className="col-4"><Input type="date" dir="ltr" value={f.dueDate} required onChange={(e) => setF({ ...f, dueDate: e.target.value })} /></Field>
          <Field label={tr('المبلغ', 'Amount')} required className="col-4"><Input type="number" min="0.01" step="0.01" dir="ltr" value={f.amount} required onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
          <Field label={tr('ملاحظات', 'Notes')} className="col-12"><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        </div>
        <ErrorNote error={error} />
      </form>
    </Modal>
  );
}

function OutgoingChequeForm({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const { tr, lang } = useApp();
  const toast = useToast();
  const accounts = useApi<FinAcc[]>('financial-accounts');
  const suppliers = useApi<{ items: { id: string; code: string; nameAr: string }[] }>('suppliers?pageSize=100');
  const [f, setF] = useState({ chequeNumber: '', issueDate: today(), dueDate: today(), amount: '', supplierId: '', financialAccountId: '', note: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (open) setF({ chequeNumber: '', issueDate: today(), dueDate: today(), amount: '', supplierId: '', financialAccountId: '', note: '' }); }, [open]);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const payload: Record<string, unknown> = { idempotencyKey: uuid(), chequeNumber: f.chequeNumber, issueDate: f.issueDate, dueDate: f.dueDate, amount: f.amount, supplierId: f.supplierId, financialAccountId: f.financialAccountId };
      if (f.note) payload.note = f.note;
      await post('treasury/cheques/outgoing', payload);
      toast.success(tr('تم إصدار الشيك', 'Cheque issued'));
      onSaved();
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  return (
    <Modal open={open} onClose={onClose} title={tr('إصدار شيك صادر', 'Issue outgoing cheque')} size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button><Button type="submit" form="oc-form" loading={busy} icon="save">{tr('حفظ', 'Save')}</Button></>}>
      <form id="oc-form" onSubmit={submit}>
        <div className="form-grid">
          <Field label={tr('رقم الشيك', 'Cheque number')} required className="col-4"><Input value={f.chequeNumber} required onChange={(e) => setF({ ...f, chequeNumber: e.target.value })} dir="ltr" /></Field>
          <Field label={tr('البنك (الحساب)', 'Bank account')} required className="col-4">
            <Select value={f.financialAccountId} required onChange={(e) => setF({ ...f, financialAccountId: e.target.value })}>
              <option value="">—</option>
              {(accounts.data ?? []).filter((a) => a.kind === 'BANK').map((a) => <option key={a.id} value={a.id}>{a.code} · {lang === 'ar' ? a.nameAr : a.nameEn}</option>)}
            </Select>
          </Field>
          <Field label={tr('المورد', 'Supplier')} required className="col-4">
            <Select value={f.supplierId} required onChange={(e) => setF({ ...f, supplierId: e.target.value })}>
              <option value="">—</option>
              {(suppliers.data?.items ?? []).map((s) => <option key={s.id} value={s.id}>{s.code} · {s.nameAr}</option>)}
            </Select>
          </Field>
          <Field label={tr('تاريخ الإصدار', 'Issue date')} required className="col-4"><Input type="date" dir="ltr" value={f.issueDate} required onChange={(e) => setF({ ...f, issueDate: e.target.value })} /></Field>
          <Field label={tr('تاريخ الاستحقاق', 'Due date')} required className="col-4"><Input type="date" dir="ltr" value={f.dueDate} required onChange={(e) => setF({ ...f, dueDate: e.target.value })} /></Field>
          <Field label={tr('المبلغ', 'Amount')} required className="col-4"><Input type="number" min="0.01" step="0.01" dir="ltr" value={f.amount} required onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
          <Field label={tr('ملاحظات', 'Notes')} className="col-12"><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        </div>
        <ErrorNote error={error} />
      </form>
    </Modal>
  );
}

function SettleChequeModal({ cheque, onClose, onDone }: { cheque: Cheque | null; onClose: () => void; onDone: () => void }) {
  const { tr } = useApp();
  const toast = useToast();
  const accounts = useApi<FinAcc[]>('financial-accounts');
  const [date, setDate] = useState(today());
  const [financialAccountId, setFinancialAccountId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (cheque) { setDate(today()); setFinancialAccountId(''); } }, [cheque]);
  if (!cheque) return null;
  async function submit() {
    setBusy(true); setError(null);
    try {
      const payload: Record<string, unknown> = { date };
      if (financialAccountId) payload.financialAccountId = financialAccountId;
      await post(`treasury/cheques/${cheque!.id}/settle`, payload);
      toast.success(tr('تم تحصيل الشيك', 'Cheque settled'));
      onDone();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title={`${tr('تحصيل شيك', 'Settle cheque')} ${cheque.chequeNumber}`} footer={
      <>
        <Button variant="ghost" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
        <Button loading={busy} onClick={submit}>{tr('تأكيد', 'Confirm')}</Button>
      </>
    }>
      <div className="form-grid">
        <Field label={tr('التاريخ', 'Date')} required className="col-6"><Input type="date" dir="ltr" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label={tr('حساب البنك (وارد)', 'Bank account (incoming)')} className="col-6">
          <Select value={financialAccountId} onChange={(e) => setFinancialAccountId(e.target.value)}>
            <option value="">—</option>
            {(accounts.data ?? []).filter((a) => a.kind === 'BANK').map((a) => <option key={a.id} value={a.id}>{a.code} · {a.nameAr}</option>)}
          </Select>
        </Field>
      </div>
      <ErrorNote error={error} />
    </Modal>
  );
}

function BounceChequeModal({ cheque, onClose, onDone }: { cheque: Cheque | null; onClose: () => void; onDone: () => void }) {
  const { tr } = useApp();
  const toast = useToast();
  const [date, setDate] = useState(today());
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (cheque) { setDate(today()); setReason(''); } }, [cheque]);
  if (!cheque) return null;
  async function submit() {
    setBusy(true); setError(null);
    try {
      await post(`treasury/cheques/${cheque!.id}/bounce`, { date, reason });
      toast.success(tr('تم إرجاع الشيك', 'Cheque bounced'));
      onDone();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title={`${tr('إرجاع شيك', 'Bounce cheque')} ${cheque.chequeNumber}`} footer={
      <>
        <Button variant="ghost" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
        <Button variant="danger" loading={busy} disabled={reason.trim().length < 3} onClick={submit}>{tr('تأكيد', 'Confirm')}</Button>
      </>
    }>
      <div className="form-grid">
        <Field label={tr('التاريخ', 'Date')} required className="col-4"><Input type="date" dir="ltr" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label={tr('السبب', 'Reason')} required className="col-8"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </div>
      <ErrorNote error={error} />
    </Modal>
  );
}

export function ChequesTab() {
  const { tr, lang } = useApp();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [direction, setDirection] = useState('');
  const [status, setStatus] = useState('');
  const [creating, setCreating] = useState<'IN' | 'OUT' | null>(null);
  const [settleTarget, setSettleTarget] = useState<Cheque | null>(null);
  const [bounceTarget, setBounceTarget] = useState<Cheque | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const path = useMemo(() => `treasury/cheques${queryString({ page, pageSize, direction, status })}`, [page, pageSize, direction, status]);
  const { data, error, loading, reload } = usePaged<Cheque>(path);
  useEffect(() => { if (refreshKey) reload(); }, [refreshKey]); // eslint-disable-line

  return (
    <>
      <div className="page-actions" style={{ marginBottom: 12, justifyContent: 'flex-end', gap: 8 }}>
        <Button icon="credit-card" onClick={() => setCreating('IN')}>{tr('استلام شيك', 'Receive cheque')}</Button>
        <Button variant="ghost" icon="credit-card" onClick={() => setCreating('OUT')}>{tr('إصدار شيك', 'Issue cheque')}</Button>
      </div>
      <Card>
        <div className="toolbar" style={{ padding: '12px 16px 0' }}>
          <Select value={direction} onChange={(e) => setDirection(e.target.value)} style={{ width: 'auto', minWidth: 150 }}>
            <option value="">{tr('كل الاتجاهات', 'All directions')}</option>
            <option value="INCOMING">{tr('وارد', 'Incoming')}</option>
            <option value="OUTGOING">{tr('صادر', 'Outgoing')}</option>
          </Select>
          <Select value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: 'auto', minWidth: 150 }}>
            <option value="">{tr('كل الحالات', 'All statuses')}</option>
            <option value="UNDER_COLLECTION">{tr('تحت التحصيل', 'Under collection')}</option>
            <option value="COLLECTED">{tr('محصّل', 'Collected')}</option>
            <option value="BOUNCED">{tr('مرتد', 'Bounced')}</option>
            <option value="ISSUED">{tr('صادر', 'Issued')}</option>
            <option value="PAID">{tr('مدفوع', 'Paid')}</option>
          </Select>
        </div>
        <ErrorNote error={error} />
        {loading && !data ? <Loading /> : null}
        {data ? (
          <>
            <DataTable<Cheque>
              rows={data.items}
              rowKey={(r) => r.id}
              columns={[
                { key: 'no', header: tr('رقم الشيك', 'Cheque #'), render: (r) => <span className="mono">{r.chequeNumber}</span> },
                { key: 'bank', header: tr('البنك', 'Bank'), render: (r) => r.bankName },
                { key: 'party', header: tr('الطرف', 'Party'), render: (r) => (r.customer ? r.customer.nameAr : r.supplier ? r.supplier.nameAr : '—') },
                { key: 'amount', header: tr('المبلغ', 'Amount'), align: 'end', render: (r) => <Money value={r.amount} bold /> },
                { key: 'due', header: tr('تاريخ الاستحقاق', 'Due date'), render: (r) => <DateText value={r.dueDate} /> },
                { key: 'status', header: tr('الحالة', 'Status'), render: (r) => <Badge tone={r.status === 'COLLECTED' || r.status === 'PAID' ? 'ok' : r.status === 'BOUNCED' ? 'danger' : 'warn'}>{r.status}</Badge> },
                {
                  key: 'actions',
                  header: '',
                  align: 'end',
                  width: '1%',
                  render: (r) => (
                    <div className="row-actions">
                      {r.status === 'UNDER_COLLECTION' || r.status === 'ISSUED' ? (
                        <>
                          <IconButton icon="check" title={tr('تحصيل', 'Settle')} onClick={() => setSettleTarget(r)} />
                          <IconButton icon="x" danger title={tr('إرجاع', 'Bounce')} onClick={() => setBounceTarget(r)} />
                        </>
                      ) : null}
                    </div>
                  ),
                },
              ]}
              empty={<EmptyState title={tr('لا توجد شيكات', 'No cheques')} />}
            />
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} />
          </>
        ) : null}
      </Card>

      <IncomingChequeForm open={creating === 'IN'} onClose={() => setCreating(null)} onSaved={() => { setCreating(null); setRefreshKey((n) => n + 1); }} />
      <OutgoingChequeForm open={creating === 'OUT'} onClose={() => setCreating(null)} onSaved={() => { setCreating(null); setRefreshKey((n) => n + 1); }} />
      <SettleChequeModal cheque={settleTarget} onClose={() => setSettleTarget(null)} onDone={() => { setSettleTarget(null); setRefreshKey((n) => n + 1); }} />
      <BounceChequeModal cheque={bounceTarget} onClose={() => setBounceTarget(null)} onDone={() => { setBounceTarget(null); setRefreshKey((n) => n + 1); }} />
    </>
  );
}
