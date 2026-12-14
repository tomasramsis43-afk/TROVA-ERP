'use client';

import { useApp } from '@/components/Providers';
import { PageHeader } from '@/components/ui';
import { LeavesTab } from '@/components/hr/HrTabs';

export default function Page() {
  const { tr } = useApp();
  return (
    <>
      <PageHeader title={tr('الإجازات', 'Leave')} />
      <LeavesTab />
    </>
  );
}
