'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useApp, useConfirm, useToast } from '@/components/Providers';
import { Badge, Button, Card, DataTable, DateText, EmptyState, ErrorNote, Field, Input, Loading, Modal, Money, Pagination, Select, Textarea } from '@/components/ui';
import { can, useApi, useMe, usePaged } from '@/lib/hooks';
import { post, put } from '@/lib/api';
import { queryString } from '@/lib/format';
import type { ApprovalRequest, ApprovalPolicy } from './types';

function PolicyCard({ canEdit }: { canEdit: boolean }) {
  const { tr } = useApp();
  const toast = useToast();
  const { data, error, reload } = useApi<ApprovalPolicy>('treasury/approval-policy');
  const [voucher, setVoucher] = useState('');
  const [journal, setJournal] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (data) { setVoucher(data.voucherThreshold); setJournal(data.journalThreshold); }
  }, [data]);
  const dirty = !!data && (voucher !== data.voucherThreshold || journal !== data.journalThreshold);

  async function save() {
    setBusy(true);
    try {
      await put('treasury/approval-policy', { voucherThreshold: voucher.trim(), journalThreshold: journal.trim() });
      toast.success(tr('تم حفظ حدود الاعتماد', 'Approval limits saved'));
      reload();
    } catch (err) { toast.failure((err as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <Card style={{ marginBottom: 16 }}>
      <div style={{ padding: 16 }}>
        <div className="fw-600" style={{ marginBottom: 4 }}>{tr('حدود الاعتماد (موافقة شخصين)', 'Approval limits (maker-checker)')}</div>
        <div className="muted" style={{ fontSize: 13, marginBottom: 12 }}>
          {tr('أي صرف/تحويل بهذا المبلغ أو أكثر يحتاج موافقة مستخدم آخر. القيمة 0 تُلغي الرقابة.', 'Payments/transfers at or above this amount need a second user. 0 turns the control off.')}
        </div>
        <ErrorNote error={error} />
        <div className="form-grid">
          <Field label={tr('حد الصرف والتحويل', 'Payment / transfer limit')} className="col-4">
            <Input value={voucher} onChange={(e) => setVoucher(e.target.value)} disabled={!canEdit} dir="ltr" inputMode="decimal" />
          </Field>
          <Field label={tr('حد القيود اليدوية', 'Manual journal limit')} className="col-4">
            <Input value={journal} onChange={(e) => setJournal(e.target.value)} disabled={!canEdit} dir="ltr" inputMode="decimal" />
          </Field>
          {canEdit ? (
            <div className="col-4" style={{ display: 'flex', alignItems: 'flex-end' }}>
              <Button icon="save" loading={busy} disabled={!dirty} onClick={() => void save()}>{tr('حفظ', 'Save')}</Button>
            </div>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

function RejectModal({ request, onClose, onDone }: { request: ApprovalRequest | null; onClose: () => void; onDone: () => void }) {
  const { tr } = useApp();
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (request) { setReason(''); setError(null); } }, [request]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!request) return;
    setBusy(true); setError(null);
    try {
      await post(`treasury/approvals/${request.id}/reject`, { reason: reason.trim() });
      toast.success(tr('تم رفض الطلب', 'Request rejected'));
      onDone();
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <Modal open={!!request} onClose={onClose} title={tr(`رفض الطلب #${request?.number ?? ''}`, `Reject request #${request?.number ?? ''}`)}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" form="reject-form" loading={busy} disabled={reason.trim().length < 3}>{tr('تأكيد الرفض', 'Confirm rejection')}</Button>
        </>
      }
    >
      <form id="reject-form" onSubmit={submit}>
        <div className="muted" style={{ marginBottom: 12 }}>{request?.summary}</div>
        <Field label={tr('سبب الرفض', 'Reason')} required className="col-12">
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={300} />
        </Field>
        <ErrorNote error={error} />
      </form>
    </Modal>
  );
}

export function ApprovalsTab({ onChanged }: { onChanged: () => void }) {
  const { tr } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const me = useMe();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [status, setStatus] = useState('PENDING');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<ApprovalRequest | null>(null);
  const path = useMemo(() => `treasury/approvals${queryString({ page, pageSize, status })}`, [page, pageSize, status]);
  const { data, error, loading, reload } = usePaged<ApprovalRequest>(path);
  const canDecide = can(me, 'treasury:approve');

  async function approve(r: ApprovalRequest) {
    const ok = await confirm({
      title: tr(`اعتماد الطلب #${r.number}؟`, `Approve request #${r.number}?`),
      message: tr('سيُنفَّذ السند فورًا ويُرحَّل للدفاتر، ولا يمكن التراجع عنه إلا بإلغاء السند.', 'The voucher will be created and posted immediately; it can only be undone by cancelling the voucher.'),
      confirmLabel: tr('اعتماد وتنفيذ', 'Approve & post'),
    });
    if (!ok) return;
    setBusyId(r.id);
    try {
      await post(`treasury/approvals/${r.id}/approve`);
      toast.success(tr('تم الاعتماد وتنفيذ السند', 'Approved and posted'));
      reload(); onChanged();
    } catch (err) { toast.failure((err as Error).message); }
    finally { setBusyId(null); }
  }

  return (
    <>
      <PolicyCard canEdit={can(me, 'treasury:approve') && can(me, 'settings:update')} />
      <Card>
        <div className="toolbar" style={{ padding: '12px 16px 0' }}>
          <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} style={{ width: 'auto', minWidth: 150 }}>
            <option value="PENDING">{tr('بانتظار الموافقة', 'Pending')}</option>
            <option value="APPROVED">{tr('تمت الموافقة', 'Approved')}</option>
            <option value="REJECTED">{tr('مرفوض', 'Rejected')}</option>
            <option value="">{tr('الكل', 'All')}</option>
          </Select>
        </div>
        <ErrorNote error={error} />
        {loading && !data ? <Loading /> : null}
        {data ? (
          <>
            <DataTable<ApprovalRequest>
              rows={data.items}
              rowKey={(r) => r.id}
              columns={[
                { key: 'no', header: tr('الرقم', 'No.'), width: '80px', render: (r) => <span className="mono fw-600">#{r.number}</span> },
                { key: 'date', header: tr('تاريخ الطلب', 'Requested'), width: '115px', render: (r) => <DateText value={r.requestedAt} /> },
                { key: 'summary', header: tr('البيان', 'Details'), render: (r) => (
                  <div>
                    <div>{r.summary}</div>
                    {r.decisionNote ? <div className="muted" style={{ fontSize: 12 }}>{tr('سبب الرفض: ', 'Reason: ')}{r.decisionNote}</div> : null}
                  </div>
                ) },
                { key: 'amount', header: tr('المبلغ', 'Amount'), align: 'end', render: (r) => <Money value={r.amount} bold /> },
                { key: 'status', header: tr('الحالة', 'Status'), align: 'center', render: (r) => (
                  r.status === 'PENDING' ? <Badge tone="warn">{tr('بانتظار الموافقة', 'Pending')}</Badge>
                  : r.status === 'APPROVED' ? <Badge tone="ok">{tr('تمت الموافقة', 'Approved')}</Badge>
                  : <Badge tone="danger">{tr('مرفوض', 'Rejected')}</Badge>
                ) },
                { key: 'actions', header: '', align: 'end', width: '1%', render: (r) => {
                  if (r.status !== 'PENDING' || !canDecide) return null;
                  if (me && r.requestedById === me.id) return <span className="muted" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{tr('طلبك — يعتمده شخص آخر', 'Your request — needs another approver')}</span>;
                  return (
                    <div className="page-actions" style={{ gap: 6 }}>
                      <Button loading={busyId === r.id} onClick={() => void approve(r)}>{tr('اعتماد', 'Approve')}</Button>
                      <Button variant="ghost" disabled={busyId === r.id} onClick={() => setRejecting(r)}>{tr('رفض', 'Reject')}</Button>
                    </div>
                  );
                } },
              ]}
              empty={<EmptyState title={tr('لا توجد طلبات', 'No requests')} />}
            />
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} />
          </>
        ) : null}
      </Card>
      <RejectModal request={rejecting} onClose={() => setRejecting(null)} onDone={() => { setRejecting(null); reload(); onChanged(); }} />
    </>
  );
}
