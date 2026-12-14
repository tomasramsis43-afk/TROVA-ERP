'use client';

import { useApp } from '@/components/Providers';
import { Badge, DateText } from '@/components/ui';
import { ResourcePage } from '@/components/ResourcePage';
import type { Option } from './types';
import { useEmployeeOptions, useName } from './shared';

/* ---------------- employee documents ---------------- */

const DOC_TYPES = {
  NATIONAL_ID: ['بطاقة الهوية', 'National ID'],
  CONTRACT: ['عقد عمل', 'Contract'],
  PASSPORT: ['جواز سفر', 'Passport'],
  CERTIFICATE: ['شهادة', 'Certificate'],
  LICENSE: ['رخصة', 'License'],
  MEDICAL: ['تقرير طبي', 'Medical'],
  OTHER: ['أخرى', 'Other'],
} as const;

export function DocumentsPage() {
  const { tr } = useApp();
  const name = useName();
  const employees = useEmployeeOptions();
  const typeOptions: Option[] = Object.entries(DOC_TYPES).map(([value, [ar, en]]) => ({ value, label: tr(ar, en) }));
  const typeLabel = (t: string) => typeOptions.find((o) => o.value === t)?.label ?? t;

  function expiry(value: string | null) {
    if (!value) return '—';
    const days = Math.floor((new Date(value).getTime() - Date.now()) / 86_400_000);
    const tone = days < 0 ? 'danger' : days <= 30 ? 'warn' : 'muted';
    return <Badge tone={tone}><DateText value={value} /></Badge>;
  }

  return (
    <ResourcePage<any>
      title={tr('مستندات الموظفين', 'Employee documents')}
      endpoint="hr/records/documents"
      canDelete
      filters={[
        { key: 'employeeId', label: tr('الموظف', 'Employee'), options: employees },
        { key: 'type', label: tr('النوع', 'Type'), options: typeOptions },
      ]}
      columns={[
        { key: 'emp', header: tr('الموظف', 'Employee'), render: (r) => name(r.employee) },
        { key: 'type', header: tr('النوع', 'Type'), render: (r) => typeLabel(r.type) },
        { key: 'title', header: tr('العنوان', 'Title'), render: (r) => r.title },
        { key: 'number', header: tr('الرقم', 'Number'), render: (r) => <span dir="ltr">{r.number ?? '—'}</span> },
        { key: 'expiry', header: tr('تاريخ الانتهاء', 'Expires'), render: (r) => expiry(r.expiryDate) },
      ]}
      fields={[
        { name: 'employeeId', label: tr('الموظف', 'Employee'), type: 'select', required: true, hideInEdit: true, options: employees, col: 'col-6' },
        { name: 'type', label: tr('النوع', 'Type'), type: 'select', required: true, options: typeOptions, col: 'col-6' },
        { name: 'title', label: tr('العنوان', 'Title'), required: true, col: 'col-6' },
        { name: 'number', label: tr('الرقم', 'Number'), col: 'col-6' },
        { name: 'issueDate', label: tr('تاريخ الإصدار', 'Issued on'), type: 'date', col: 'col-6' },
        { name: 'expiryDate', label: tr('تاريخ الانتهاء', 'Expires on'), type: 'date', col: 'col-6' },
        { name: 'notes', label: tr('ملاحظات', 'Notes'), type: 'textarea', col: 'col-12' },
      ]}
      createLabel={tr('مستند جديد', 'New document')}
    />
  );
}
