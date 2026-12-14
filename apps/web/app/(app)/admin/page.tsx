'use client';

import { useState } from 'react';
import { useApp } from '@/components/Providers';
import { PageHeader, Tabs } from '@/components/ui';
import { CompanyTab } from './_tabs/CompanyTab';
import { UsersTab } from './_tabs/UsersTab';
import { RolesTab } from './_tabs/RolesTab';
import { SettingsTab } from './_tabs/SettingsTab';
import { PeriodsTab } from './_tabs/PeriodsTab';
import { AuditTab } from './_tabs/AuditTab';

export default function AdminPage() {
  const { tr, lang } = useApp();
  const [tab, setTab] = useState<'company' | 'users' | 'roles' | 'settings' | 'periods' | 'audit'>('company');
  return (
    <>
      <PageHeader title={tr('الإدارة والصلاحيات', 'Administration & permissions')} sub={tr('بيانات الشركة والمستخدمون والأدوار والإعدادات والفترات والرقابة', 'Company profile, users, roles, settings, fiscal periods and audit')} />
      <div style={{ marginBottom: 16 }}>
        <Tabs value={tab} onChange={setTab} tabs={[
          { id: 'company', label: tr('بيانات الشركة', 'Company profile') },
          { id: 'users', label: tr('المستخدمون', 'Users') },
          { id: 'roles', label: tr('الأدوار', 'Roles') },
          { id: 'settings', label: tr('الإعدادات', 'Settings') },
          { id: 'periods', label: tr('الفترات المالية', 'Fiscal periods') },
          { id: 'audit', label: tr('سجل الرقابة', 'Audit log') },
        ]} />
      </div>
      {tab === 'company' ? <CompanyTab /> : null}
      {tab === 'users' ? <UsersTab /> : null}
      {tab === 'roles' ? <RolesTab /> : null}
      {tab === 'settings' ? <SettingsTab /> : null}
      {tab === 'periods' ? <PeriodsTab /> : null}
      {tab === 'audit' ? <AuditTab /> : null}
    </>
  );
}
