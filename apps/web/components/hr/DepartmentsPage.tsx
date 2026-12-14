'use client';

import { useApp } from '@/components/Providers';
import { ResourcePage } from '@/components/ResourcePage';
import { useEmployeeOptions, useDepartmentOptions, useName, activeBadge } from './shared';

/* ---------------- departments ---------------- */

export function DepartmentsPage() {
  const { tr } = useApp();
  const name = useName();
  const departments = useDepartmentOptions();
  const employees = useEmployeeOptions();
  return (
    <ResourcePage<any>
      title={tr('الإدارات والأقسام', 'Departments')}
      endpoint="hr/records/departments"
      canDelete
      columns={[
        { key: 'code', header: tr('الكود', 'Code'), width: '100px', render: (r) => <span className="tree-code">{r.code}</span> },
        { key: 'name', header: tr('الاسم', 'Name'), render: (r) => name(r) },
        { key: 'parent', header: tr('تتبع', 'Parent'), render: (r) => r.parent?.nameAr ?? '—' },
        { key: 'count', header: tr('الموظفون', 'Employees'), align: 'center', render: (r) => r._count?.employees ?? 0 },
        { key: 'status', header: tr('الحالة', 'Status'), align: 'center', render: (r) => activeBadge(r.isActive, tr) },
      ]}
      fields={[
        { name: 'code', label: tr('الكود', 'Code'), required: true, hideInEdit: true, col: 'col-3' },
        { name: 'nameAr', label: tr('الاسم بالعربية', 'Arabic name'), required: true, col: 'col-5' },
        { name: 'nameEn', label: tr('الاسم بالإنجليزية', 'English name'), col: 'col-4' },
        { name: 'parentId', label: tr('تتبع إدارة', 'Parent department'), type: 'select', options: departments, col: 'col-4' },
        { name: 'managerId', label: tr('المدير', 'Manager'), type: 'select', options: employees, col: 'col-4' },
        { name: 'isActive', label: tr('نشط', 'Active'), type: 'checkbox', hideInCreate: true, col: 'col-4' },
      ]}
      createLabel={tr('إدارة جديدة', 'New department')}
    />
  );
}
