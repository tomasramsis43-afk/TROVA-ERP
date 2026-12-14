'use client';

import Link from 'next/link';
import React, { useState } from 'react';
import { useApp, useToast } from '@/components/Providers';
import { Button, Card, Check, DataTable, DateText, EmptyState, ErrorNote, Field, Input, Modal, PageHeader, Pagination, Tabs, Textarea } from '@/components/ui';
import { ActivityForm } from '@/components/crm/ActivityForm';
import { ACTIVITY_TYPES, CustomerRef, endOfToday, label } from '@/components/crm/shared';
import { post } from '@/lib/api';
import { can, useMe, usePaged, useUrlParam } from '@/lib/hooks';
import { queryString } from '@/lib/format';

interface Activity {
  id: string;
  type: string;
  subject: string;
  notes: string | null;
  outcome: string | null;
  dueAt: string;
  doneAt: string | null;
  assigneeName: string | null;
  customer: CustomerRef | null;
  lead: { id: string; name: string; phone: string | null } | null;
  ticket: { id: string; number: number; subject: string } | null;
}
type View = 'today' | 'overdue' | 'upcoming' | 'done';

export default function FollowUpsPage() {
  const { tr } = useApp();
  const me = useMe();
  const fromUrl = useUrlParam('view') as View | null;
  const [picked, setPicked] = useState<View | null>(null);
  const [mine, setMine] = useState(false);
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [closing, setClosing] = useState<Activity | null>(null);
  const [dayEnd] = useState(endOfToday);
  const view = picked ?? fromUrl ?? 'today';
  const { data, error, loading, reload } = usePaged<Activity>(`crm/activities${queryString({ view, dayEnd, mine: mine ? 'true' : '', page, pageSize: 25 })}`);

  return (
    <>
      <PageHeader title={tr('المتابعات', 'Follow-ups')}>
        {can(me, 'crm:create') ? <Button icon="plus" onClick={() => setCreating(true)}>{tr('متابعة جديدة', 'New follow-up')}</Button> : null}
      </PageHeader>
      <Tabs<View>
        value={view}
        onChange={(v) => { setPicked(v); setPage(1); }}
        tabs={[
          { id: 'today', label: tr('اليوم', 'Today') },
          { id: 'overdue', label: tr('متأخرة', 'Overdue') },
          { id: 'upcoming', label: tr('قادمة', 'Upcoming') },
          { id: 'done', label: tr('تمت', 'Done') },
        ]}
      />
      <Card>
        <div className="toolbar" style={{ padding: '14px 16px 0' }}>
          <Check checked={mine} onChange={(v) => { setMine(v); setPage(1); }} label={tr('متابعاتي فقط', 'Only mine')} />
        </div>
        <ErrorNote error={error} />
        <DataTable<Activity>
          rows={data?.items ?? []}
          rowKey={(r) => r.id}
          loading={loading && !data}
          empty={<EmptyState title={tr('لا توجد متابعات', 'No follow-ups')} />}
          columns={[
            { key: 'due', header: tr('الموعد', 'Due'), render: (r) => <DateText value={r.dueAt} time /> },
            { key: 'type', header: tr('النوع', 'Type'), render: (r) => label(ACTIVITY_TYPES, r.type, tr) },
            { key: 'subject', header: tr('الموضوع', 'Subject'), render: (r) => <>{r.subject}{r.outcome || r.notes ? <div className="muted">{r.outcome || r.notes}</div> : null}</> },
            {
              key: 'who',
              header: tr('العميل', 'Customer'),
              render: (r) => (r.customer ? <Link href={`/crm/customers?id=${r.customer.id}`}>{r.customer.nameAr}</Link> : r.lead?.name ?? '—'),
            },
            { key: 'phone', header: tr('الهاتف', 'Phone'), render: (r) => <span dir="ltr">{r.customer?.phone ?? r.lead?.phone ?? '—'}</span> },
            { key: 'assignee', header: tr('المسؤول', 'Assignee'), render: (r) => r.assigneeName ?? '—' },
            {
              key: 'act',
              header: '',
              align: 'end',
              render: (r) => (!r.doneAt && can(me, 'crm:update') ? <Button size="sm" icon="check" onClick={() => setClosing(r)}>{tr('تم', 'Done')}</Button> : null),
            },
          ]}
        />
        {data ? <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /> : null}
      </Card>
      {creating ? <ActivityForm onClose={() => setCreating(false)} onSaved={() => { setCreating(false); reload(); }} /> : null}
      {closing ? <Complete activity={closing} onClose={() => setClosing(null)} onSaved={() => { setClosing(null); reload(); }} /> : null}
    </>
  );
}

function Complete({ activity, onClose, onSaved }: { activity: Activity; onClose: () => void; onSaved: () => void }) {
  const { tr } = useApp();
  const toast = useToast();
  const [outcome, setOutcome] = useState('');
  const [nextDueAt, setNextDueAt] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post(`crm/activities/${activity.id}/complete`, { outcome, nextDueAt: nextDueAt ? new Date(nextDueAt).toISOString() : undefined });
      toast.success(tr('تم الحفظ', 'Saved'));
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={activity.subject}>
      <form onSubmit={submit} className="form-grid">
        <Field label={tr('نتيجة المتابعة', 'Outcome')} required className="col-12">
          <Textarea value={outcome} required minLength={2} onChange={(e) => setOutcome(e.target.value)} />
        </Field>
        <Field label={tr('موعد المتابعة التالية', 'Next follow-up')} className="col-12">
          <Input type="datetime-local" dir="ltr" value={nextDueAt} onChange={(e) => setNextDueAt(e.target.value)} />
        </Field>
        <div className="col-12"><ErrorNote error={error} /></div>
        <div className="col-12" style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button type="button" variant="ghost" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" loading={busy} icon="check">{tr('إنهاء المتابعة', 'Complete')}</Button>
        </div>
      </form>
    </Modal>
  );
}
