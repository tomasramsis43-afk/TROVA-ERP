'use client';

import { useApp } from '@/components/Providers';
import { PageHeader } from '@/components/ui';
import { AdvancesTab } from '@/components/hr/HrTabs';

export default function Page() {
  const { tr } = useApp();
  return (
    <>
      <PageHeader title={tr('السلف', 'Advances')} />
      <AdvancesTab />
    </>
  );
}
