'use client';

import { useState } from 'react';
import { useApp } from '@/components/Providers';
import { Badge, Card, DataTable, EmptyState, ErrorNote, Input, Loading, PageHeader } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { useName } from './shared';

/* ---------------- leave balances ---------------- */

export function LeaveBalancesPage() {
  const { tr } = useApp();
  const name = useName();
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const { data, error, loading } = useApi<any>(`hr/leave-balances?year=${year}`);
  return (
    <>
      <PageHeader title={tr('أرصدة الإجازات', 'Leave balances')} />
      <Card>
        <div className="toolbar" style={{ padding: '12px 16px 0' }}>
          <Input type="number" dir="ltr" style={{ width: 120 }} value={year} min={2000} max={2100} onChange={(e) => setYear(e.target.value)} />
        </div>
        <ErrorNote error={error} />
        {loading && !data ? <Loading /> : null}
        {data ? (
          <DataTable<any>
            rows={data.items}
            rowKey={(r) => r.employeeId}
            columns={[
              { key: 'code', header: tr('الكود', 'Code'), width: '100px', render: (r) => <span className="tree-code">{r.code}</span> },
              { key: 'name', header: tr('الموظف', 'Employee'), render: (r) => name(r) },
              { key: 'dept', header: tr('القسم', 'Department'), render: (r) => r.department ?? '—' },
              { key: 'entitled', header: tr('الاستحقاق السنوي', 'Annual entitlement'), align: 'center', render: (r) => r.entitled },
              { key: 'taken', header: tr('المستخدم', 'Taken'), align: 'center', render: (r) => r.annualTaken },
              { key: 'remaining', header: tr('المتبقي', 'Remaining'), align: 'center', render: (r) => <Badge tone={r.remaining <= 0 ? 'danger' : r.remaining <= 5 ? 'warn' : 'ok'}>{r.remaining}</Badge> },
              { key: 'sick', header: tr('مرضي', 'Sick'), align: 'center', render: (r) => r.sickTaken },
              { key: 'unpaid', header: tr('بدون راتب', 'Unpaid'), align: 'center', render: (r) => r.unpaidTaken },
            ]}
            empty={<EmptyState title={tr('لا يوجد موظفون', 'No employees')} />}
          />
        ) : null}
      </Card>
    </>
  );
}
