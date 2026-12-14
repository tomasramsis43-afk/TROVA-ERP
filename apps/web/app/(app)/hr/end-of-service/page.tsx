'use client';

import { useApp } from '@/components/Providers';
import { PageHeader } from '@/components/ui';
import { EndOfServiceTab } from '@/components/hr/HrTabs';

export default function Page() {
  const { tr } = useApp();
  return (
    <>
      <PageHeader title={tr('نهاية الخدمة والمخالصة', 'End of service')} />
      <EndOfServiceTab />
    </>
  );
}
