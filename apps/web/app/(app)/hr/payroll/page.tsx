'use client';

import { useApp } from '@/components/Providers';
import { PageHeader } from '@/components/ui';
import { PayrollTab } from '@/components/hr/HrTabs';

export default function Page() {
  const { tr } = useApp();
  return (
    <>
      <PageHeader title={tr('المرتبات', 'Payroll')} />
      <PayrollTab />
    </>
  );
}
