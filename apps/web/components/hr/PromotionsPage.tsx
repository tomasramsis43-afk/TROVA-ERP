'use client';

import { useState } from 'react';
import { useApp, useToast } from '@/components/Providers';
import { Badge, DateText, IconButton, Money } from '@/components/ui';
import { ResourcePage } from '@/components/ResourcePage';
import { can, useMe } from '@/lib/hooks';
import { post } from '@/lib/api';
import { today } from '@/lib/format';
import { useEmployeeOptions, useName } from './shared';

/* ---------------- promotions ---------------- */

export function PromotionsPage() {
  const { tr } = useApp();
  const toast = useToast();
  const me = useMe();
  const name = useName();
  const employees = useEmployeeOptions();
  const [version, setVersion] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function decide(id: string, approve: boolean) {
    setBusyId(id);
    try {
      await post(`hr/promotions/${id}/decide`, { approve });
      toast.success(approve ? tr('تم اعتماد الترقية', 'Promotion approved') : tr('تم رفض الترقية', 'Promotion rejected'));
      setVersion((v) => v + 1);
    } catch (err) {
      toast.failure((err as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  const statusTone = { PENDING: 'warn', APPROVED: 'ok', REJECTED: 'danger' } as const;
  const statusLabel = { PENDING: tr('بانتظار الاعتماد', 'Pending'), APPROVED: tr('معتمدة', 'Approved'), REJECTED: tr('مرفوضة', 'Rejected') } as const;

  return (
    <ResourcePage<any>
      key={version}
      title={tr('الترقيات', 'Promotions')}
      endpoint="hr/records/promotions"
      canEdit={false}
      canDelete
      searchable={false}
      filters={[{ key: 'status', label: tr('الحالة', 'Status'), options: Object.entries(statusLabel).map(([value, label]) => ({ value, label })) }]}
      columns={[
        { key: 'emp', header: tr('الموظف', 'Employee'), render: (r) => name(r.employee) },
        { key: 'title', header: tr('المسمى', 'Title'), render: (r) => `${r.fromTitle ?? '—'} ← ${r.toTitle}` },
        { key: 'old', header: tr('الراتب الحالي', 'Current salary'), align: 'end', render: (r) => <Money value={r.oldSalary} /> },
        { key: 'new', header: tr('الراتب الجديد', 'New salary'), align: 'end', render: (r) => <Money value={r.newSalary} bold /> },
        { key: 'eff', header: tr('تاريخ السريان', 'Effective'), render: (r) => <DateText value={r.effectiveDate} /> },
        { key: 'status', header: tr('الحالة', 'Status'), align: 'center', render: (r) => <Badge tone={statusTone[r.status as keyof typeof statusTone]}>{statusLabel[r.status as keyof typeof statusLabel]}</Badge> },
      ]}
      fields={[
        { name: 'employeeId', label: tr('الموظف', 'Employee'), type: 'select', required: true, options: employees, col: 'col-6' },
        { name: 'toTitle', label: tr('المسمى الجديد', 'New title'), required: true, col: 'col-6' },
        { name: 'newSalary', label: tr('الراتب الجديد', 'New salary'), type: 'money', required: true, col: 'col-4' },
        { name: 'effectiveDate', label: tr('تاريخ السريان', 'Effective date'), type: 'date', required: true, defaultValue: today(), col: 'col-4' },
        { name: 'reason', label: tr('السبب', 'Reason'), type: 'textarea', col: 'col-12' },
      ]}
      createLabel={tr('ترقية جديدة', 'New promotion')}
      rowActions={(r) =>
        r.status === 'PENDING' && can(me, 'hr:approve') ? (
          <>
            <IconButton icon="check" title={tr('اعتماد', 'Approve')} disabled={busyId === r.id} onClick={() => decide(r.id, true)} />
            <IconButton icon="x" title={tr('رفض', 'Reject')} disabled={busyId === r.id} onClick={() => decide(r.id, false)} />
          </>
        ) : null
      }
    />
  );
}
