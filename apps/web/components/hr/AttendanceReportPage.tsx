'use client';

import { useState } from 'react';
import { useApp } from '@/components/Providers';
import { Badge, Button, Card, DataTable, EmptyState, ErrorNote, Input, Loading, PageHeader, SummaryStrip } from '@/components/ui';
import { CompanyProfile, printReportDocument } from '@/components/PrintTemplates';
import { useApi } from '@/lib/hooks';
import { today } from '@/lib/format';
import { useName } from './shared';

/* ---------------- monthly attendance report ---------------- */

export function AttendanceReportPage() {
  const { tr, lang } = useApp();
  const name = useName();
  const [period, setPeriod] = useState(today().slice(0, 7));
  const { data, error, loading } = useApi<any>(`hr/attendance-report?period=${period}`);
  const company = useApi<CompanyProfile>('company-profile');

  function print() {
    if (!data) return;
    printReportDocument(
      {
        title: tr('تقرير الحضور الشهري', 'Monthly attendance report'),
        subtitle: period,
        summary: [
          { label: tr('حضور', 'Present'), value: String(data.totals.present) },
          { label: tr('تأخير', 'Late'), value: String(data.totals.late) },
          { label: tr('غياب', 'Absent'), value: String(data.totals.absent) },
          { label: tr('إجازة', 'On leave'), value: String(data.totals.onLeave) },
        ],
        columns: [
          { header: tr('الكود', 'Code') },
          { header: tr('الموظف', 'Employee') },
          { header: tr('القسم', 'Department') },
          { header: tr('حضور', 'Present'), align: 'end' },
          { header: tr('تأخير', 'Late'), align: 'end' },
          { header: tr('غياب', 'Absent'), align: 'end' },
          { header: tr('إجازة', 'Leave'), align: 'end' },
          { header: tr('ساعات العمل', 'Hours'), align: 'end' },
        ],
        rows: data.items.map((r: any) => [r.code, name(r), r.department ?? '', r.present, r.late, r.absent, r.onLeave, r.workedHours]),
      },
      company.data ?? null,
      lang,
    );
  }

  return (
    <>
      <PageHeader title={tr('تقرير الحضور الشهري', 'Monthly attendance')}>
        <Button variant="ghost" icon="printer" onClick={print} disabled={!data}>{tr('طباعة', 'Print')}</Button>
      </PageHeader>
      <Card>
        <div className="toolbar" style={{ padding: '12px 16px 0' }}>
          <Input type="month" dir="ltr" style={{ width: 160 }} value={period} onChange={(e) => setPeriod(e.target.value)} />
        </div>
        <ErrorNote error={error} />
        {loading && !data ? <Loading /> : null}
        {data ? (
          <>
            <div style={{ padding: 16 }}>
              <SummaryStrip
                items={[
                  { label: tr('حضور', 'Present'), value: data.totals.present },
                  { label: tr('تأخير', 'Late'), value: data.totals.late },
                  { label: tr('غياب', 'Absent'), value: data.totals.absent },
                  { label: tr('إجازة', 'On leave'), value: data.totals.onLeave },
                  { label: tr('ساعات العمل', 'Hours'), value: data.totals.workedHours },
                ]}
              />
            </div>
            <DataTable<any>
              rows={data.items}
              rowKey={(r) => r.employeeId}
              columns={[
                { key: 'code', header: tr('الكود', 'Code'), width: '100px', render: (r) => <span className="tree-code">{r.code}</span> },
                { key: 'name', header: tr('الموظف', 'Employee'), render: (r) => name(r) },
                { key: 'dept', header: tr('القسم', 'Department'), render: (r) => r.department ?? '—' },
                { key: 'present', header: tr('حضور', 'Present'), align: 'center', render: (r) => r.present },
                { key: 'late', header: tr('تأخير', 'Late'), align: 'center', render: (r) => r.late },
                { key: 'absent', header: tr('غياب', 'Absent'), align: 'center', render: (r) => (r.absent ? <Badge tone="danger">{r.absent}</Badge> : 0) },
                { key: 'leave', header: tr('إجازة', 'Leave'), align: 'center', render: (r) => r.onLeave },
                { key: 'hours', header: tr('ساعات العمل', 'Hours'), align: 'end', render: (r) => r.workedHours },
              ]}
              empty={<EmptyState title={tr('لا يوجد موظفون', 'No employees')} />}
            />
          </>
        ) : null}
      </Card>
    </>
  );
}
