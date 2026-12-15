'use client';

import React, { useState } from 'react';
import { useApp } from '@/components/Providers';
import { Card, CardHead, DataTable, EmptyState, ErrorNote, Loading, Money, PageHeader } from '@/components/ui';
import { ResourcePage } from '@/components/ResourcePage';
import { useApi } from '@/lib/hooks';

type VarianceRow = {
  id: string;
  account: { code: string; nameAr: string; nameEn: string };
  budget: string;
  actual: string;
  variance: string;
  note?: string | null;
};

export default function BudgetsPage() {
  const { tr, lang } = useApp();
  const [year, setYear] = useState(new Date().getUTCFullYear());
  const [month, setMonth] = useState(new Date().getUTCMonth() + 1);
  const accounts = useApi<{ id: string; code: string; nameAr: string; nameEn: string }[]>('accounting/accounts');
  const variance = useApi<{ rows: VarianceRow[]; totals: { budget: string; actual: string; variance: string } }>(`accounting/budgets/variance?year=${year}&month=${month}`);

  return (
    <>
      <PageHeader
        title={tr('الموازنات والمقارنة', 'Budgets & variance')}
        sub={tr('موازنات شهرية لكل حساب مع المقارنة بالأرقام الفعلية من القيود المرحّلة', 'Monthly budgets per account compared with posted actuals')}
      />
      <ResourcePage<any>
        canEdit={false}
        title={tr('الموازنات', 'Budgets')}
        endpoint={`accounting/budgets?year=${year}&month=${month}`}
        searchable={false}
        createLabel={tr('موازنة جديدة', 'New budget')}
        columns={[
          { key: 'year', header: tr('السنة', 'Year'), width: '90px', render: (r) => r.year },
          { key: 'month', header: tr('الشهر', 'Month'), width: '90px', render: (r) => r.month === 0 ? tr('سنوي', 'Annual') : r.month },
          { key: 'account', header: tr('الحساب', 'Account'), render: (r) => r.account ? `${r.account.code} · ${lang === 'ar' ? r.account.nameAr : r.account.nameEn}` : r.accountId },
          { key: 'amount', header: tr('الموازنة', 'Budget'), align: 'end', render: (r) => <Money value={r.amount} /> },
          { key: 'note', header: tr('ملاحظات', 'Notes'), render: (r) => r.note || '—' },
        ]}
        fields={[
          { name: 'year', label: tr('السنة', 'Year'), type: 'number', required: true, col: 'col-3', defaultValue: String(year) },
          { name: 'month', label: tr('الشهر (0 = سنوي)', 'Month (0 = annual)'), type: 'number', required: true, col: 'col-3', defaultValue: String(month) },
          { name: 'accountId', label: tr('الحساب', 'Account'), type: 'select', required: true, col: 'col-6', options: (accounts.data ?? []).map((a) => ({ value: a.id, label: `${a.code} · ${lang === 'ar' ? a.nameAr : a.nameEn}` })) },
          { name: 'amount', label: tr('المبلغ', 'Amount'), type: 'money', required: true, col: 'col-6' },
          { name: 'note', label: tr('ملاحظات', 'Notes'), col: 'col-6' },
        ]}
      />
      <Card style={{ marginTop: 16 }}>
        <CardHead
          title={tr('الموازنة مقابل الفعلي', 'Budget vs actual')}
          sub={`${year} / ${month}`}
        >
          <div style={{ display: 'flex', gap: 8 }}>
            <select className="input" value={year} onChange={(e) => setYear(Number(e.target.value))}>
              {[year - 2, year - 1, year, year + 1].map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            <select className="input" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
        </CardHead>
        <ErrorNote error={variance.error} />
        {variance.loading && !variance.data ? <Loading /> : null}
        <DataTable<VarianceRow>
          rows={variance.data?.rows ?? []}
          rowKey={(r) => r.id}
          columns={[
            { key: 'account', header: tr('الحساب', 'Account'), render: (r) => `${r.account.code} · ${lang === 'ar' ? r.account.nameAr : r.account.nameEn}` },
            { key: 'budget', header: tr('الموازنة', 'Budget'), align: 'end', render: (r) => <Money value={r.budget} /> },
            { key: 'actual', header: tr('الفعلي', 'Actual'), align: 'end', render: (r) => <Money value={r.actual} /> },
            {
              key: 'variance', header: tr('الانحراف', 'Variance'), align: 'end',
              render: (r) => <span style={{ color: Number(r.variance) > 0 ? '#b42318' : '#067647' }}><Money value={r.variance} /></span>,
            },
          ]}
          empty={<EmptyState title={tr('لا توجد موازنات', 'No budgets')} />}
        />
      </Card>
    </>
  );
}
