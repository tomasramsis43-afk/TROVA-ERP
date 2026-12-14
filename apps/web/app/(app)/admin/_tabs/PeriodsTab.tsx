'use client';

import React, { useState } from 'react';
import { useApp, useConfirm, useToast } from '@/components/Providers';
import { Badge, Button, Card, DataTable, DateText, EmptyState, ErrorNote, Field, Input, Loading, Modal } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { post } from '@/lib/api';
import type { Period } from './types';

/* ---------------- periods ---------------- */

export function PeriodsTab() {
  const { tr, lang } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, error, loading, reload } = useApi<Period[]>('fiscal-periods');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: '', startDate: '', endDate: '' });
  const [busy, setBusy] = useState(false);
  const [ferr, setFerr] = useState<string | null>(null);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setFerr(null);
    try {
      await post('fiscal-periods', form);
      toast.success(tr('تم إنشاء الفترة', 'Period created'));
      setCreating(false);
      reload();
    } catch (err) { setFerr((err as Error).message); }
    finally { setBusy(false); }
  }

  async function closePeriod(id: string) {
    const ok = await confirm({
      title: tr('إغلاق الفترة المالية', 'Close fiscal period'),
      message: tr('لن يمكن ترحيل قيود جديدة على هذه الفترة. تأكد من مراجعة الأرصدة أولًا.', 'No new journals can be posted to this period. Review the balances first.'),
      confirmLabel: tr('إغلاق', 'Close'),
      danger: true,
    });
    if (!ok) return;
    setBusy(true); setFerr(null);
    try {
      await post(`fiscal-periods/${id}/close`, {});
      toast.success(tr('تم إغلاق الفترة', 'Period closed'));
      reload();
    } catch (err) { setFerr((err as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <>
      <div className="page-actions" style={{ marginBottom: 12, justifyContent: 'flex-end' }}>
        <Button icon="plus" onClick={() => setCreating(true)}>{tr('فترة جديدة', 'New period')}</Button>
      </div>
      <Card>
        <ErrorNote error={error} />
        {loading && !data ? <Loading /> : null}
        {data ? (
          <DataTable<Period>
            rows={data}
            rowKey={(r) => r.id}
            columns={[
              { key: 'name', header: tr('الاسم', 'Name'), render: (r) => r.name },
              { key: 'start', header: tr('البداية', 'Start'), render: (r) => <DateText value={r.startDate} /> },
              { key: 'end', header: tr('النهاية', 'End'), render: (r) => <DateText value={r.endDate} /> },
              { key: 'status', header: tr('الحالة', 'Status'), render: (r) => (r.status === 'OPEN' ? <Badge tone="ok">{tr('مفتوحة', 'Open')}</Badge> : <Badge tone="muted">{tr('مغلقة', 'Closed')}</Badge>) },
              { key: 'entries', header: tr('قيود', 'Entries'), align: 'end', render: (r) => r._count?.entries ?? 0 },
              {
                key: 'actions',
                header: '',
                align: 'end',
                width: '1%',
                render: (r) => (r.status === 'OPEN' ? <Button size="sm" variant="danger" onClick={() => closePeriod(r.id)}>{tr('إغلاق', 'Close')}</Button> : null),
              },
            ]}
            empty={<EmptyState title={tr('لا توجد فترات', 'No periods')} />}
          />
        ) : null}
      </Card>
      <ErrorNote error={ferr} />

      <Modal open={creating} onClose={() => setCreating(false)} title={tr('فترة مالية جديدة', 'New fiscal period')} footer={
        <>
          <Button variant="ghost" onClick={() => setCreating(false)}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" form="p-form" loading={busy} icon="save">{tr('حفظ', 'Save')}</Button>
        </>
      }>
        <form id="p-form" onSubmit={create}>
          <div className="form-grid">
            <Field label={tr('الاسم', 'Name')} required className="col-12"><Input value={form.name} required onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label={tr('البداية', 'Start')} required className="col-6"><Input type="date" dir="ltr" value={form.startDate} required onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></Field>
            <Field label={tr('النهاية', 'End')} required className="col-6"><Input type="date" dir="ltr" value={form.endDate} required onChange={(e) => setForm({ ...form, endDate: e.target.value })} /></Field>
          </div>
          <ErrorNote error={ferr} />
        </form>
      </Modal>
    </>
  );
}
