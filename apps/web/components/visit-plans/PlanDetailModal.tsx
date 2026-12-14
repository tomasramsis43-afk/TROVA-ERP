'use client';

import Link from 'next/link';
import React, { useState } from 'react';
import { useApp, useToast } from '@/components/Providers';
import { Alert, Badge, Button, DataTable, DateText, ErrorNote, Loading, Modal, SummaryStrip } from '@/components/ui';
import { post } from '@/lib/api';
import { can, useApi, useMe } from '@/lib/hooks';
import { visitOutcomeLabel, visitOutcomeTone } from '@/lib/visits';
import { PlanEditor } from './PlanEditor';
import { PlanDetail, PlanStop, localDay, planStatus, purposeLabel, stopStatus } from './shared';

/** One plan with the result of every stop; the office sends, edits or cancels it from here. */
export function PlanDetailModal({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { tr } = useApp();
  const toast = useToast();
  const me = useMe();
  const { data: plan, error, loading, setData } = useApi<PlanDetail>(`visit-plans/${id}`);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<'send' | 'cancel' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const open = plan && plan.status !== 'CANCELLED' && plan.planDate >= localDay(-1);
  const act = async (kind: 'send' | 'cancel') => {
    if (kind === 'cancel' && !window.confirm(tr('إلغاء الخطة؟ ستختفي من هاتف المندوب.', 'Cancel the plan? It disappears from the representative’s phone.'))) return;
    setBusy(kind);
    setActionError(null);
    try {
      const saved = await post<PlanDetail>(`visit-plans/${id}/${kind}`, {});
      setData(saved);
      onChanged();
      toast.success(kind === 'send' ? tr('أُرسلت الخطة إلى هاتف المندوب', 'Plan sent to the representative’s phone') : tr('أُلغيت الخطة', 'Plan cancelled'));
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  if (editing && plan) {
    return <PlanEditor plan={plan} onClose={() => setEditing(false)} onSaved={(p) => { setData(p); setEditing(false); onChanged(); }} />;
  }

  const status = plan ? planStatus(plan.status, tr) : null;
  return (
    <Modal
      open
      size="xl"
      onClose={onClose}
      title={plan ? `${tr('خطة', 'Plan for')} ${plan.representative.nameAr}` : tr('خطة الزيارات', 'Visit plan')}
      subtitle={plan ? <>{plan.planDate} · <Badge tone={status!.tone}>{status!.label}</Badge></> : undefined}
      footer={plan ? (
        <>
          <Button variant="ghost" onClick={onClose}>{tr('إغلاق', 'Close')}</Button>
          {open && can(me, 'visit_plans:cancel') ? <Button variant="danger-ghost" onClick={() => void act('cancel')} loading={busy === 'cancel'}>{tr('إلغاء الخطة', 'Cancel plan')}</Button> : null}
          {open && can(me, 'visit_plans:update') ? <Button variant="soft" icon="edit" onClick={() => setEditing(true)}>{tr('تعديل', 'Edit')}</Button> : null}
          {open && plan.status === 'DRAFT' && can(me, 'visit_plans:update') ? <Button icon="send" onClick={() => void act('send')} loading={busy === 'send'}>{tr('إرسال للمندوب', 'Send to representative')}</Button> : null}
        </>
      ) : undefined}
    >
      <ErrorNote error={error} />
      {loading && !plan ? <Loading /> : null}
      {plan ? (
        <>
          <SummaryStrip
            items={[
              { label: tr('العملاء', 'Stops'), value: plan.total },
              { label: tr('تمت', 'Done'), value: plan.visited },
              { label: tr('متبقية', 'Pending'), value: plan.pending },
              { label: tr('فاتت', 'Missed'), value: plan.missed },
              { label: tr('وقت الإرسال', 'Sent at'), value: plan.sentAt ? <DateText value={plan.sentAt} time /> : '—' },
            ]}
          />
          {plan.notes ? <Alert tone="info">{plan.notes}</Alert> : null}
          {actionError ? <Alert tone="error">{actionError}</Alert> : null}
          <DataTable<PlanStop>
            rows={plan.items}
            rowKey={(r) => r.id}
            columns={[
              { key: 'n', header: '#', render: (r) => r.sequence },
              { key: 'customer', header: tr('العميل', 'Customer'), render: (r) => <><Link href={`/crm/customers?id=${r.customer.id}`}>{r.customer.nameAr}</Link><div className="muted">{r.customer.address ?? r.customer.code}</div></> },
              { key: 'phone', header: tr('الهاتف', 'Phone'), render: (r) => <span dir="ltr">{r.customer.phone ?? '—'}</span> },
              { key: 'purpose', header: tr('الغرض', 'Purpose'), render: (r) => <>{purposeLabel(r.purpose, tr)}{r.timeWindow ? <div className="muted">{r.timeWindow}</div> : null}</> },
              { key: 'note', header: tr('ملاحظة المكتب', 'Office note'), render: (r) => r.note ?? '—' },
              { key: 'status', header: tr('الحالة', 'Status'), render: (r) => { const s = stopStatus(r.status, tr); return <Badge tone={s.tone}>{s.label}</Badge>; } },
              {
                key: 'result',
                header: tr('نتيجة الزيارة', 'Visit result'),
                render: (r) => (r.outcome ? (
                  <>
                    <Badge tone={visitOutcomeTone(r.outcome)}>{visitOutcomeLabel(r.outcome, tr)}</Badge>
                    {r.visitedAt ? <div className="muted"><DateText value={r.visitedAt} time /></div> : null}
                    {r.visitNote ? <div className="muted">{r.visitNote}</div> : null}
                  </>
                ) : '—'),
              },
            ]}
          />
        </>
      ) : null}
    </Modal>
  );
}
