'use client';

import { useApp } from '@/components/Providers';
import { Badge, DateText } from '@/components/ui';
import { ResourcePage } from '@/components/ResourcePage';
import { useEmployeeOptions, useName } from './shared';

/* ---------------- performance reviews ---------------- */

export function ReviewsPage() {
  const { tr } = useApp();
  const name = useName();
  const employees = useEmployeeOptions();
  return (
    <ResourcePage<any>
      title={tr('تقييمات الأداء', 'Performance reviews')}
      endpoint="hr/records/reviews"
      canDelete
      searchable={false}
      filters={[{ key: 'employeeId', label: tr('الموظف', 'Employee'), options: employees }]}
      columns={[
        { key: 'emp', header: tr('الموظف', 'Employee'), render: (r) => name(r.employee) },
        { key: 'period', header: tr('الفترة', 'Period'), render: (r) => <span dir="ltr">{r.period}</span> },
        { key: 'score', header: tr('الدرجة', 'Score'), align: 'center', render: (r) => <Badge tone={r.score >= 80 ? 'ok' : r.score >= 60 ? 'warn' : 'danger'}>{r.score}</Badge> },
        { key: 'date', header: tr('التاريخ', 'Date'), render: (r) => <DateText value={r.createdAt} /> },
      ]}
      fields={[
        { name: 'employeeId', label: tr('الموظف', 'Employee'), type: 'select', required: true, hideInEdit: true, options: employees, col: 'col-6' },
        { name: 'period', label: tr('الفترة', 'Period'), required: true, hideInEdit: true, placeholder: '2026-Q4', col: 'col-3' },
        { name: 'score', label: tr('الدرجة من 100', 'Score (0-100)'), type: 'number', required: true, min: '0', col: 'col-3' },
        { name: 'strengths', label: tr('نقاط القوة', 'Strengths'), type: 'textarea', col: 'col-6' },
        { name: 'improvements', label: tr('نقاط التحسين', 'Improvements'), type: 'textarea', col: 'col-6' },
      ]}
      createLabel={tr('تقييم جديد', 'New review')}
    />
  );
}
