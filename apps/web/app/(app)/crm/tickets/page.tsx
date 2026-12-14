'use client';

import Link from 'next/link';
import React, { useState } from 'react';
import { useApp, useToast } from '@/components/Providers';
import { Button, Card, Check, DataTable, DateText, DetailGrid, EmptyState, ErrorNote, Field, Input, Loading, Modal, PageHeader, Pagination, Select, Textarea } from '@/components/ui';
import { ActivityForm } from '@/components/crm/ActivityForm';
import { ACTIVITY_TYPES, CustomerPicker, CustomerRef, PRIORITIES, TICKET_STATUSES, TICKET_TYPES, Tag, label, options, useAssigneeOptions } from '@/components/crm/shared';
import { patch, post } from '@/lib/api';
import { can, useApi, useDebounced, useMe, usePaged, useUrlParam } from '@/lib/hooks';
import { queryString } from '@/lib/format';

interface Ticket {
  id: string;
  number: number;
  subject: string;
  description: string | null;
  type: string;
  priority: string;
  status: string;
  assignedToId: string | null;
  assigneeName: string | null;
  dueAt: string;
  resolution: string | null;
  rating: number | null;
  createdAt: string;
  customer: CustomerRef;
}
interface TicketDetail extends Ticket {
  activities: { id: string; type: string; subject: string; notes: string | null; outcome: string | null; dueAt: string; doneAt: string | null; assigneeName: string | null }[];
}

const isLate = (t: Ticket) => !['RESOLVED', 'CLOSED'].includes(t.status) && new Date(t.dueAt).getTime() < Date.now();

export default function TicketsPage() {
  const { tr } = useApp();
  const me = useMe();
  const overdueParam = useUrlParam('overdue') === 'true';
  const [overdue, setOverdue] = useState<boolean | null>(null);
  const [status, setStatus] = useState('ACTIVE');
  const [priority, setPriority] = useState('');
  const [draft, setDraft] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const q = useDebounced(draft, 350).trim();
  const onlyLate = overdue ?? overdueParam;
  const { data, error, loading, reload } = usePaged<Ticket>(`crm/tickets${queryString({ page, pageSize: 25, status, priority, q, overdue: onlyLate ? 'true' : '' })}`);

  return (
    <>
      <PageHeader title={tr('الشكاوى وطلبات الخدمة', 'Tickets')}>
        {can(me, 'crm:create') ? <Button icon="plus" onClick={() => setCreating(true)}>{tr('طلب جديد', 'New ticket')}</Button> : null}
      </PageHeader>
      <Card>
        <div className="toolbar" style={{ padding: '14px 16px 0' }}>
          <Input value={draft} onChange={(e) => { setDraft(e.target.value); setPage(1); }} placeholder={tr('رقم الطلب أو الموضوع أو العميل', 'Number, subject or customer')} style={{ width: 280 }} />
          <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} style={{ width: 'auto' }} aria-label={tr('الحالة', 'Status')}>
            <option value="ACTIVE">{tr('غير المغلقة', 'Active')}</option>
            <option value="">{tr('الكل', 'All')}</option>
            {options(TICKET_STATUSES, tr).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
          <Select value={priority} onChange={(e) => { setPriority(e.target.value); setPage(1); }} style={{ width: 'auto' }} aria-label={tr('الأولوية', 'Priority')}>
            <option value="">{tr('كل الأولويات', 'Any priority')}</option>
            {options(PRIORITIES, tr).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
          <Check checked={onlyLate} onChange={(v) => { setOverdue(v); setPage(1); }} label={tr('المتأخرة فقط', 'Past due only')} />
        </div>
        <ErrorNote error={error} />
        <DataTable<Ticket>
          rows={data?.items ?? []}
          rowKey={(r) => r.id}
          loading={loading && !data}
          onRowClick={(r) => setOpenId(r.id)}
          empty={<EmptyState title={tr('لا توجد طلبات', 'No tickets')} />}
          columns={[
            { key: 'no', header: '#', width: '70px', render: (r) => <span className="tree-code">{r.number}</span> },
            { key: 'subject', header: tr('الموضوع', 'Subject'), render: (r) => r.subject },
            { key: 'customer', header: tr('العميل', 'Customer'), render: (r) => r.customer.nameAr },
            { key: 'type', header: tr('النوع', 'Type'), render: (r) => label(TICKET_TYPES, r.type, tr) },
            { key: 'priority', header: tr('الأولوية', 'Priority'), render: (r) => <Tag map={PRIORITIES} value={r.priority} /> },
            { key: 'status', header: tr('الحالة', 'Status'), render: (r) => <Tag map={TICKET_STATUSES} value={r.status} /> },
            { key: 'due', header: tr('مهلة الحل', 'Due'), render: (r) => <span className={isLate(r) ? 'neg' : ''}><DateText value={r.dueAt} time /></span> },
            { key: 'who', header: tr('المسؤول', 'Assignee'), render: (r) => r.assigneeName ?? '—' },
          ]}
        />
        {data ? <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /> : null}
      </Card>
      {creating ? <NewTicket onClose={() => setCreating(false)} onSaved={() => { setCreating(false); reload(); }} /> : null}
      {openId ? <TicketModal id={openId} onClose={() => setOpenId(null)} onChanged={reload} /> : null}
    </>
  );
}

function NewTicket({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { tr } = useApp();
  const toast = useToast();
  const assignees = useAssigneeOptions();
  const [customer, setCustomer] = useState<CustomerRef | null>(null);
  const [form, setForm] = useState({ subject: '', type: 'COMPLAINT', priority: 'MEDIUM', assignedToId: '', description: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!customer) return setError(tr('اختر العميل', 'Choose a customer'));
    setBusy(true);
    setError(null);
    try {
      await post('crm/tickets', {
        customerId: customer.id,
        subject: form.subject,
        type: form.type,
        priority: form.priority,
        assignedToId: form.assignedToId || undefined,
        description: form.description || undefined,
      });
      toast.success(tr('تم تسجيل الطلب', 'Ticket created'));
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={tr('طلب جديد', 'New ticket')} size="lg">
      <form onSubmit={submit} className="form-grid">
        <Field label={tr('العميل', 'Customer')} required className="col-12"><CustomerPicker value={customer} onChange={setCustomer} /></Field>
        <Field label={tr('الموضوع', 'Subject')} required className="col-12">
          <Input value={form.subject} required minLength={2} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
        </Field>
        <Field label={tr('النوع', 'Type')} required className="col-4">
          <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            {options(TICKET_TYPES, tr).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        </Field>
        <Field label={tr('الأولوية', 'Priority')} required className="col-4">
          <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
            {options(PRIORITIES, tr).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        </Field>
        <Field label={tr('المسؤول', 'Assignee')} className="col-4">
          <Select value={form.assignedToId} onChange={(e) => setForm({ ...form, assignedToId: e.target.value })}>
            <option value="">{tr('أنا', 'Me')}</option>
            {assignees.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        </Field>
        <Field label={tr('التفاصيل', 'Details')} className="col-12">
          <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </Field>
        <div className="col-12"><ErrorNote error={error} /></div>
        <div className="col-12" style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button type="button" variant="ghost" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" loading={busy} icon="save">{tr('حفظ', 'Save')}</Button>
        </div>
      </form>
    </Modal>
  );
}

function TicketModal({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { tr } = useApp();
  const me = useMe();
  const { data, error, reload } = useApi<TicketDetail>(`crm/tickets/${id}`);
  const [adding, setAdding] = useState(false);

  return (
    <>
      <Modal open onClose={adding ? () => setAdding(false) : onClose} title={data ? `#${data.number} · ${data.subject}` : tr('الطلب', 'Ticket')} size="xl">
        <ErrorNote error={error} />
        {!data ? <Loading /> : (
          <>
            <DetailGrid
              items={[
                { label: tr('العميل', 'Customer'), value: <Link href={`/crm/customers?id=${data.customer.id}`}>{data.customer.code} · {data.customer.nameAr}</Link> },
                { label: tr('الهاتف', 'Phone'), value: <span dir="ltr">{data.customer.phone ?? '—'}</span> },
                { label: tr('النوع', 'Type'), value: label(TICKET_TYPES, data.type, tr) },
                { label: tr('فتح في', 'Opened'), value: <DateText value={data.createdAt} time /> },
                { label: tr('مهلة الحل', 'Due'), value: <DateText value={data.dueAt} time /> },
              ]}
            />
            {data.description ? <p style={{ whiteSpace: 'pre-wrap' }}>{data.description}</p> : null}
            {can(me, 'crm:update') ? <TicketEditor ticket={data} onSaved={() => { reload(); onChanged(); }} /> : null}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '16px 0 8px' }}>
              <strong>{tr('سجل المتابعة', 'History')}</strong>
              {can(me, 'crm:create') ? <Button size="sm" icon="plus" onClick={() => setAdding(true)}>{tr('متابعة', 'Follow-up')}</Button> : null}
            </div>
            <DataTable
              rows={data.activities}
              rowKey={(r) => r.id}
              empty={<EmptyState title={tr('لا توجد متابعات', 'No follow-ups')} />}
              columns={[
                { key: 'type', header: tr('النوع', 'Type'), render: (r) => label(ACTIVITY_TYPES, r.type, tr) },
                { key: 'subject', header: tr('الموضوع', 'Subject'), render: (r) => <>{r.subject}{r.outcome || r.notes ? <div className="muted">{r.outcome || r.notes}</div> : null}</> },
                { key: 'due', header: tr('الموعد', 'Due'), render: (r) => <DateText value={r.dueAt} time /> },
                { key: 'done', header: tr('تمت', 'Done'), render: (r) => (r.doneAt ? <DateText value={r.doneAt} time /> : '—') },
                { key: 'who', header: tr('المسؤول', 'Assignee'), render: (r) => r.assigneeName ?? '—' },
              ]}
            />
          </>
        )}
      </Modal>
      {adding ? <ActivityForm link={{ ticketId: id }} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); reload(); }} /> : null}
    </>
  );
}

function TicketEditor({ ticket, onSaved }: { ticket: Ticket; onSaved: () => void }) {
  const { tr } = useApp();
  const toast = useToast();
  const assignees = useAssigneeOptions();
  const [form, setForm] = useState({
    status: ticket.status,
    priority: ticket.priority,
    assignedToId: ticket.assignedToId ?? '',
    resolution: ticket.resolution ?? '',
    rating: ticket.rating ? String(ticket.rating) : '',
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const done = ['RESOLVED', 'CLOSED'].includes(form.status);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await patch(`crm/tickets/${ticket.id}`, {
        status: form.status,
        priority: form.priority !== ticket.priority ? form.priority : undefined,
        assignedToId: form.assignedToId !== ticket.assignedToId ? form.assignedToId || undefined : undefined,
        resolution: form.resolution || undefined,
        rating: done && form.rating ? Number(form.rating) : undefined,
      });
      toast.success(tr('تم الحفظ', 'Saved'));
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="form-grid">
      <Field label={tr('الحالة', 'Status')} className="col-3">
        <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
          {options(TICKET_STATUSES, tr).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
      </Field>
      <Field label={tr('الأولوية', 'Priority')} className="col-3">
        <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
          {options(PRIORITIES, tr).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
      </Field>
      <Field label={tr('المسؤول', 'Assignee')} className="col-3">
        <Select value={form.assignedToId} onChange={(e) => setForm({ ...form, assignedToId: e.target.value })}>
          <option value="">—</option>
          {assignees.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
      </Field>
      {done ? (
        <Field label={tr('تقييم العميل', 'Rating')} className="col-3">
          <Select value={form.rating} onChange={(e) => setForm({ ...form, rating: e.target.value })}>
            <option value="">—</option>
            {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
        </Field>
      ) : null}
      <Field label={tr('الحل المتخذ', 'Resolution')} required={done} className="col-12">
        <Textarea value={form.resolution} required={done} onChange={(e) => setForm({ ...form, resolution: e.target.value })} />
      </Field>
      <div className="col-12"><ErrorNote error={error} /></div>
      <div className="col-12" style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <Button type="submit" loading={busy} icon="save">{tr('حفظ التغييرات', 'Save changes')}</Button>
      </div>
    </form>
  );
}
