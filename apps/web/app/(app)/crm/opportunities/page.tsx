'use client';

import React, { useState } from 'react';
import { useApp, useToast } from '@/components/Providers';
import { Button, Card, DataTable, DateText, EmptyState, ErrorNote, Field, IconButton, Input, Modal, Money, PageHeader, Pagination, Select, Textarea } from '@/components/ui';
import { ActivityForm } from '@/components/crm/ActivityForm';
import { LEAD_SOURCES, LEAD_STAGES, Tag, options, useAssigneeOptions } from '@/components/crm/shared';
import { patch, post } from '@/lib/api';
import { can, useDebounced, useMe, usePaged } from '@/lib/hooks';
import { queryString } from '@/lib/format';

interface Lead {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  source: string;
  stage: string;
  expectedValue: string;
  notes: string | null;
  lostReason: string | null;
  customerId: string | null;
  assignedToId: string | null;
  assigneeName: string | null;
  createdAt: string;
}

export default function OpportunitiesPage() {
  const { tr } = useApp();
  const me = useMe();
  const [stage, setStage] = useState('');
  const [draft, setDraft] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Lead | 'new' | null>(null);
  const [following, setFollowing] = useState<Lead | null>(null);
  const [converting, setConverting] = useState<Lead | null>(null);
  const q = useDebounced(draft, 350).trim();
  const { data, error, loading, reload } = usePaged<Lead>(`crm/leads${queryString({ stage, q, page, pageSize: 25 })}`);
  const done = () => { setEditing(null); setFollowing(null); setConverting(null); reload(); };

  return (
    <>
      <PageHeader title={tr('العملاء المحتملون', 'Opportunities')}>
        {can(me, 'crm:create') ? <Button icon="plus" onClick={() => setEditing('new')}>{tr('عميل محتمل', 'New lead')}</Button> : null}
      </PageHeader>
      <Card>
        <div className="toolbar" style={{ padding: '14px 16px 0' }}>
          <Input value={draft} onChange={(e) => { setDraft(e.target.value); setPage(1); }} placeholder={tr('الاسم أو الهاتف', 'Name or phone')} style={{ width: 240 }} />
          <Select value={stage} onChange={(e) => { setStage(e.target.value); setPage(1); }} style={{ width: 'auto' }} aria-label={tr('المرحلة', 'Stage')}>
            <option value="">{tr('كل المراحل', 'All stages')}</option>
            {options(LEAD_STAGES, tr).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        </div>
        <ErrorNote error={error} />
        <DataTable<Lead>
          rows={data?.items ?? []}
          rowKey={(r) => r.id}
          loading={loading && !data}
          empty={<EmptyState title={tr('لا يوجد عملاء محتملون', 'No leads')} />}
          columns={[
            { key: 'name', header: tr('النشاط', 'Business'), render: (r) => <>{r.name}{r.contactName ? <div className="muted">{r.contactName}</div> : null}</> },
            { key: 'phone', header: tr('الهاتف', 'Phone'), render: (r) => <span dir="ltr">{r.phone ?? '—'}</span> },
            { key: 'stage', header: tr('المرحلة', 'Stage'), render: (r) => <Tag map={LEAD_STAGES} value={r.stage} /> },
            { key: 'value', header: tr('القيمة المتوقعة', 'Value'), align: 'end', render: (r) => <Money value={r.expectedValue} /> },
            { key: 'who', header: tr('المسؤول', 'Assignee'), render: (r) => r.assigneeName ?? '—' },
            { key: 'date', header: tr('أضيف في', 'Added'), render: (r) => <DateText value={r.createdAt} /> },
            {
              key: 'act',
              header: '',
              align: 'end',
              render: (r) => (
                <div className="row-actions">
                  {can(me, 'crm:create') ? <IconButton icon="clock" title={tr('متابعة', 'Follow-up')} onClick={() => setFollowing(r)} /> : null}
                  {!r.customerId && can(me, 'crm:update') ? <IconButton icon="edit" title={tr('تعديل', 'Edit')} onClick={() => setEditing(r)} /> : null}
                  {!r.customerId && can(me, 'crm:update') && can(me, 'customers:create') ? (
                    <Button size="sm" onClick={() => setConverting(r)}>{tr('تحويل لعميل', 'Convert')}</Button>
                  ) : null}
                </div>
              ),
            },
          ]}
        />
        {data ? <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /> : null}
      </Card>
      {editing ? <LeadForm lead={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={done} /> : null}
      {following ? <ActivityForm link={{ leadId: following.id }} onClose={() => setFollowing(null)} onSaved={done} /> : null}
      {converting ? <Convert lead={converting} onClose={() => setConverting(null)} onSaved={done} /> : null}
    </>
  );
}

function LeadForm({ lead, onClose, onSaved }: { lead: Lead | null; onClose: () => void; onSaved: () => void }) {
  const { tr } = useApp();
  const toast = useToast();
  const assignees = useAssigneeOptions();
  const [form, setForm] = useState({
    name: lead?.name ?? '',
    contactName: lead?.contactName ?? '',
    phone: lead?.phone ?? '',
    source: lead?.source ?? 'PHONE',
    stage: lead?.stage ?? 'NEW',
    expectedValue: lead?.expectedValue ?? '',
    assignedToId: lead?.assignedToId ?? '',
    lostReason: lead?.lostReason ?? '',
    notes: lead?.notes ?? '',
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm({ ...form, [key]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const common = {
      name: form.name,
      contactName: form.contactName || undefined,
      phone: form.phone || undefined,
      expectedValue: form.expectedValue || undefined,
      assignedToId: form.assignedToId || undefined,
      notes: form.notes || undefined,
    };
    try {
      if (lead) {
        await patch(`crm/leads/${lead.id}`, {
          ...common,
          // Sent even when empty so a field can be cleared.
          contactName: form.contactName,
          phone: form.phone,
          notes: form.notes,
          assignedToId: form.assignedToId !== lead.assignedToId ? common.assignedToId : undefined,
          stage: form.stage,
          lostReason: form.stage === 'LOST' ? form.lostReason : undefined,
        });
      }
      else await post('crm/leads', { ...common, source: form.source });
      toast.success(tr('تم الحفظ', 'Saved'));
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={lead ? lead.name : tr('عميل محتمل', 'New lead')} size="lg">
      <form onSubmit={submit} className="form-grid">
        <Field label={tr('اسم النشاط', 'Business name')} required className="col-6"><Input value={form.name} required minLength={2} onChange={set('name')} /></Field>
        <Field label={tr('الشخص المسؤول', 'Contact')} className="col-6"><Input value={form.contactName} onChange={set('contactName')} /></Field>
        <Field label={tr('الهاتف', 'Phone')} className="col-4"><Input type="tel" dir="ltr" value={form.phone} onChange={set('phone')} /></Field>
        <Field label={tr('القيمة المتوقعة', 'Expected value')} className="col-4"><Input type="number" dir="ltr" min="0" step="0.01" value={form.expectedValue} onChange={set('expectedValue')} /></Field>
        {lead ? (
          <Field label={tr('المرحلة', 'Stage')} className="col-4">
            <Select value={form.stage} onChange={set('stage')}>
              {options(LEAD_STAGES, tr).filter((o) => o.value !== 'WON').map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </Field>
        ) : (
          <Field label={tr('المصدر', 'Source')} className="col-4">
            <Select value={form.source} onChange={set('source')}>
              {options(LEAD_SOURCES, tr).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </Field>
        )}
        <Field label={tr('المسؤول', 'Assignee')} className="col-4">
          <Select value={form.assignedToId} onChange={set('assignedToId')}>
            <option value="">{tr('أنا', 'Me')}</option>
            {assignees.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        </Field>
        {form.stage === 'LOST' ? (
          <Field label={tr('سبب عدم التعاقد', 'Reason lost')} required className="col-8"><Input value={form.lostReason} required onChange={set('lostReason')} /></Field>
        ) : null}
        <Field label={tr('ملاحظات', 'Notes')} className="col-12"><Textarea value={form.notes} onChange={set('notes')} /></Field>
        <div className="col-12"><ErrorNote error={error} /></div>
        <div className="col-12" style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button type="button" variant="ghost" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" loading={busy} icon="save">{tr('حفظ', 'Save')}</Button>
        </div>
      </form>
    </Modal>
  );
}

function Convert({ lead, onClose, onSaved }: { lead: Lead; onClose: () => void; onSaved: () => void }) {
  const { tr } = useApp();
  const toast = useToast();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post(`crm/leads/${lead.id}/convert`, { code });
      toast.success(tr('تمت إضافة العميل', 'Customer created'));
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={tr(`تحويل «${lead.name}» إلى عميل`, `Convert ${lead.name}`)}>
      <form onSubmit={submit} className="form-grid">
        <Field label={tr('كود العميل', 'Customer code')} required className="col-12">
          <Input dir="ltr" value={code} required pattern="[A-Za-z0-9._\-]{1,30}" onChange={(e) => setCode(e.target.value)} />
        </Field>
        <div className="col-12"><ErrorNote error={error} /></div>
        <div className="col-12" style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button type="button" variant="ghost" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" loading={busy} icon="check">{tr('تحويل', 'Convert')}</Button>
        </div>
      </form>
    </Modal>
  );
}
