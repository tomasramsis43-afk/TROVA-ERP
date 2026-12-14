'use client';

import { useApp } from '@/components/Providers';
import { Badge, DateText } from '@/components/ui';
import { ResourcePage } from '@/components/ResourcePage';
import { today } from '@/lib/format';
import type { Option } from './types';
import { useDepartmentOptions } from './shared';

/* ---------------- recruitment ---------------- */

export function VacanciesPage() {
  const { tr } = useApp();
  const departments = useDepartmentOptions();
  const statusOptions: Option[] = [
    { value: 'OPEN', label: tr('مفتوحة', 'Open') },
    { value: 'CLOSED', label: tr('مغلقة', 'Closed') },
  ];
  return (
    <ResourcePage<any>
      title={tr('الوظائف الشاغرة', 'Job vacancies')}
      endpoint="hr/records/vacancies"
      canDelete
      filters={[{ key: 'status', label: tr('الحالة', 'Status'), options: statusOptions }]}
      columns={[
        { key: 'title', header: tr('الوظيفة', 'Position'), render: (r) => r.title },
        { key: 'dept', header: tr('القسم', 'Department'), render: (r) => r.department?.nameAr ?? '—' },
        { key: 'openings', header: tr('العدد المطلوب', 'Openings'), align: 'center', render: (r) => r.openings },
        { key: 'applicants', header: tr('المتقدمون', 'Applicants'), align: 'center', render: (r) => r._count?.applicants ?? 0 },
        { key: 'opened', header: tr('تاريخ الفتح', 'Opened'), render: (r) => <DateText value={r.openedAt} /> },
        { key: 'status', header: tr('الحالة', 'Status'), align: 'center', render: (r) => (r.status === 'OPEN' ? <Badge tone="ok">{tr('مفتوحة', 'Open')}</Badge> : <Badge tone="muted">{tr('مغلقة', 'Closed')}</Badge>) },
      ]}
      fields={[
        { name: 'title', label: tr('المسمى الوظيفي', 'Position'), required: true, col: 'col-6' },
        { name: 'departmentId', label: tr('القسم', 'Department'), type: 'select', options: departments, col: 'col-3' },
        { name: 'openings', label: tr('العدد المطلوب', 'Openings'), type: 'number', defaultValue: '1', min: '1', col: 'col-3' },
        { name: 'status', label: tr('الحالة', 'Status'), type: 'select', options: statusOptions, defaultValue: 'OPEN', col: 'col-3' },
        { name: 'openedAt', label: tr('تاريخ الفتح', 'Opened on'), type: 'date', defaultValue: today(), col: 'col-3' },
        { name: 'description', label: tr('الوصف', 'Description'), type: 'textarea', col: 'col-12' },
      ]}
      createLabel={tr('وظيفة جديدة', 'New vacancy')}
    />
  );
}
