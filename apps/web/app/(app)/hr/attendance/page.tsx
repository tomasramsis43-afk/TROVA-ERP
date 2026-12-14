'use client';

import { useApp } from '@/components/Providers';
import { PageHeader } from '@/components/ui';
import { AttendanceTab } from '@/components/hr/HrTabs';

export default function Page() {
  const { tr } = useApp();
  return (
    <>
      <PageHeader title={tr('الحضور والانصراف', 'Attendance')} />
      <AttendanceTab />
    </>
  );
}
