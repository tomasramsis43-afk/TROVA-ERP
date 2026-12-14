'use client';

import { useApp } from '@/components/Providers';
import { ResourcePage } from '@/components/ResourcePage';
import { useName, activeBadge } from './shared';

/* ---------------- shifts ---------------- */

export function ShiftsPage() {
  const { tr } = useApp();
  const name = useName();
  return (
    <ResourcePage<any>
      title={tr('الورديات', 'Shifts')}
      endpoint="hr/records/shifts"
      canDelete
      columns={[
        { key: 'code', header: tr('الكود', 'Code'), width: '100px', render: (r) => <span className="tree-code">{r.code}</span> },
        { key: 'name', header: tr('الاسم', 'Name'), render: (r) => name(r) },
        { key: 'start', header: tr('البداية', 'Start'), align: 'center', render: (r) => <span dir="ltr">{r.startTime}</span> },
        { key: 'end', header: tr('النهاية', 'End'), align: 'center', render: (r) => <span dir="ltr">{r.endTime}</span> },
        { key: 'grace', header: tr('سماح التأخير (دقيقة)', 'Grace (min)'), align: 'center', render: (r) => r.graceMinutes },
        { key: 'count', header: tr('الموظفون', 'Employees'), align: 'center', render: (r) => r._count?.employees ?? 0 },
        { key: 'status', header: tr('الحالة', 'Status'), align: 'center', render: (r) => activeBadge(r.isActive, tr) },
      ]}
      fields={[
        { name: 'code', label: tr('الكود', 'Code'), required: true, hideInEdit: true, col: 'col-3' },
        { name: 'nameAr', label: tr('الاسم بالعربية', 'Arabic name'), required: true, col: 'col-5' },
        { name: 'nameEn', label: tr('الاسم بالإنجليزية', 'English name'), col: 'col-4' },
        { name: 'startTime', label: tr('بداية الوردية', 'Start time'), required: true, col: 'col-3', placeholder: '08:00' },
        { name: 'endTime', label: tr('نهاية الوردية', 'End time'), required: true, col: 'col-3', placeholder: '16:00' },
        { name: 'graceMinutes', label: tr('سماح التأخير (دقيقة)', 'Grace (min)'), type: 'number', defaultValue: '15', min: '0', col: 'col-3' },
        { name: 'isActive', label: tr('نشط', 'Active'), type: 'checkbox', hideInCreate: true, col: 'col-3' },
      ]}
      createLabel={tr('وردية جديدة', 'New shift')}
    />
  );
}
