'use client';

import { useState } from 'react';
import { useApp } from '@/components/Providers';
import { Button, Card, DataTable, EmptyState, ErrorNote, IconButton, Loading, Modal, Money, PageHeader, Select } from '@/components/ui';
import { CompanyProfile, printReportDocument } from '@/components/PrintTemplates';
import { useApi } from '@/lib/hooks';
import { useName } from './shared';

/* ---------------- payslips ---------------- */

export function PayslipsPage() {
  const { tr, lang } = useApp();
  const name = useName();
  const runs = useApi<any[]>('hr/payroll');
  const company = useApi<CompanyProfile>('company-profile');
  const [runId, setRunId] = useState('');
  const run = useApi<any>(runId ? `hr/payroll/${runId}` : null);
  const [slip, setSlip] = useState<any | null>(null);

  const gross = (l: any) => Number(l.baseSalary) + Number(l.allowance);
  const deductions = (l: any) => Number(l.absenceDeduction) + Number(l.socialInsurance) + Number(l.incomeTax) + Number(l.advanceDeduction);
  const money = (n: number | string) => Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function printSlips(lines: any[]) {
    printReportDocument(
      {
        title: tr('مفردات المرتب', 'Payslip'),
        subtitle: run.data?.period,
        columns: [
          { header: tr('الموظف', 'Employee') },
          { header: tr('الأساسي', 'Base'), align: 'end' },
          { header: tr('البدلات', 'Allowance'), align: 'end' },
          { header: tr('غياب', 'Absence'), align: 'end' },
          { header: tr('تأمينات', 'Insurance'), align: 'end' },
          { header: tr('ضريبة', 'Tax'), align: 'end' },
          { header: tr('سلف', 'Advances'), align: 'end' },
          { header: tr('الصافي', 'Net'), align: 'end' },
        ],
        rows: lines.map((l) => [name(l.employee), money(l.baseSalary), money(l.allowance), money(l.absenceDeduction), money(l.socialInsurance), money(l.incomeTax), money(l.advanceDeduction), money(l.netPay)]),
      },
      company.data ?? null,
      lang,
    );
  }

  return (
    <>
      <PageHeader title={tr('مفردات المرتب', 'Payslips')}>
        <Button variant="ghost" icon="printer" disabled={!run.data?.lines?.length} onClick={() => printSlips(run.data.lines)}>{tr('طباعة الكل', 'Print all')}</Button>
      </PageHeader>
      <Card>
        <div className="toolbar" style={{ padding: '12px 16px 0' }}>
          <Select value={runId} onChange={(e) => setRunId(e.target.value)} style={{ width: 'auto', minWidth: 200 }}>
            <option value="">{tr('اختر الشهر', 'Select month')}</option>
            {(runs.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.period}</option>)}
          </Select>
        </div>
        <ErrorNote error={runs.error || run.error} />
        {run.loading && !run.data ? <Loading /> : null}
        {runId && run.data ? (
          <DataTable<any>
            rows={run.data.lines ?? []}
            rowKey={(r) => r.id}
            onRowClick={(r) => setSlip(r)}
            columns={[
              { key: 'emp', header: tr('الموظف', 'Employee'), render: (r) => name(r.employee) },
              { key: 'gross', header: tr('الإجمالي', 'Gross'), align: 'end', render: (r) => <Money value={gross(r)} /> },
              { key: 'ded', header: tr('الاستقطاعات', 'Deductions'), align: 'end', render: (r) => <Money value={deductions(r)} /> },
              { key: 'net', header: tr('الصافي', 'Net'), align: 'end', render: (r) => <Money value={r.netPay} bold /> },
              { key: 'print', header: '', width: '60px', render: (r) => <IconButton icon="printer" title={tr('طباعة', 'Print')} onClick={(e) => { e.stopPropagation(); printSlips([r]); }} /> },
            ]}
            empty={<EmptyState />}
          />
        ) : null}
        {!runId ? <EmptyState title={tr('اختر شهراً لعرض المفردات', 'Select a month')} /> : null}
      </Card>
      <Modal open={!!slip} onClose={() => setSlip(null)} title={slip ? name(slip.employee) : ''}>
        {slip ? (
          <DataTable<any>
            compact
            rows={[
              { k: tr('الأساسي', 'Base'), v: slip.baseSalary },
              { k: tr('البدلات', 'Allowance'), v: slip.allowance },
              { k: tr('خصم الغياب', 'Absence'), v: slip.absenceDeduction },
              { k: tr('تأمينات الموظف', 'Employee insurance'), v: slip.socialInsurance },
              { k: tr('ضريبة كسب العمل', 'Income tax'), v: slip.incomeTax },
              { k: tr('السلف', 'Advances'), v: slip.advanceDeduction },
              { k: tr('الصافي', 'Net'), v: slip.netPay },
            ]}
            rowKey={(r) => r.k}
            columns={[
              { key: 'k', header: '', render: (r) => r.k },
              { key: 'v', header: '', align: 'end', render: (r) => <Money value={r.v} bold={r.k === tr('الصافي', 'Net')} /> },
            ]}
          />
        ) : null}
      </Modal>
    </>
  );
}
