'use client';

import React, { useState } from 'react';
import { useApp, useToast } from '@/components/Providers';
import { Button, ErrorNote, Field, Input, Modal, Select, Textarea } from '@/components/ui';
import { post } from '@/lib/api';
import { ACTIVITY_TYPES, CustomerPicker, CustomerRef, options, useAssigneeOptions } from './shared';

/** A new follow-up. `link` fixes what it belongs to; without it the user picks a customer. */
export function ActivityForm({ link, onClose, onSaved }: { link?: { customerId?: string; leadId?: string; ticketId?: string }; onClose: () => void; onSaved: () => void }) {
  const { tr } = useApp();
  const toast = useToast();
  const assignees = useAssigneeOptions();
  const [customer, setCustomer] = useState<CustomerRef | null>(null);
  const [form, setForm] = useState({ type: 'CALL', subject: '', dueAt: '', assignedToId: '', notes: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const note = form.type === 'NOTE';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!link && !customer) return setError(tr('اختر العميل', 'Choose a customer'));
    setBusy(true);
    setError(null);
    try {
      await post('crm/activities', {
        type: form.type,
        subject: form.subject,
        notes: form.notes || undefined,
        dueAt: !note && form.dueAt ? new Date(form.dueAt).toISOString() : undefined,
        assignedToId: form.assignedToId || undefined,
        ...(link ?? { customerId: customer!.id }),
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
    <Modal open onClose={onClose} title={tr('متابعة جديدة', 'New follow-up')} size="lg">
      <form onSubmit={submit} className="form-grid">
        {!link ? (
          <Field label={tr('العميل', 'Customer')} required className="col-12">
            <CustomerPicker value={customer} onChange={setCustomer} />
          </Field>
        ) : null}
        <Field label={tr('النوع', 'Type')} required className="col-4">
          <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            {options(ACTIVITY_TYPES, tr).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        </Field>
        <Field label={tr('الموضوع', 'Subject')} required className="col-8">
          <Input value={form.subject} required minLength={2} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
        </Field>
        {!note ? (
          <Field label={tr('الموعد', 'Due')} required className="col-6">
            <Input type="datetime-local" dir="ltr" value={form.dueAt} required onChange={(e) => setForm({ ...form, dueAt: e.target.value })} />
          </Field>
        ) : null}
        <Field label={tr('المسؤول', 'Assignee')} className="col-6">
          <Select value={form.assignedToId} onChange={(e) => setForm({ ...form, assignedToId: e.target.value })}>
            <option value="">{tr('أنا', 'Me')}</option>
            {assignees.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        </Field>
        <Field label={tr('تفاصيل', 'Details')} className="col-12">
          <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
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
