'use client';

import React, { useMemo, useState } from 'react';
import { useApp, useToast } from '@/components/Providers';
import { Badge, BadgeTone, Button, Card, Check, CardHead, DataTable, DateText, EmptyState, ErrorNote, Field, IconButton, Input, Loading, Modal, Money, PageHeader, Pagination, Select, SummaryStrip, Textarea } from '@/components/ui';
import { ResourcePage } from '@/components/ResourcePage';
import { CompanyProfile, printReportDocument } from '@/components/PrintTemplates';
import { can, useApi, useMe, usePaged } from '@/lib/hooks';
import { post } from '@/lib/api';
import { queryString, today } from '@/lib/format';

type Option = { value: string; label: string };
type EmployeeRow = { id: string; code: string; nameAr: string; nameEn?: string | null };

function useEmployeeOptions(): Option[] {
  const { data } = useApi<{ items: EmployeeRow[] }>('hr/employees?pageSize=100');
  return useMemo(() => (data?.items ?? []).map((e) => ({ value: e.id, label: `${e.code} · ${e.nameAr}` })), [data]);
}

function useDepartmentOptions(): Option[] {
  const { data } = useApi<{ items: { id: string; code: string; nameAr: string }[] }>('hr/records/departments?pageSize=100');
  return useMemo(() => (data?.items ?? []).map((d) => ({ value: d.id, label: d.nameAr })), [data]);
}

function useName() {
  const { lang } = useApp();
  return (r: { nameAr?: string; nameEn?: string | null } | null | undefined) => (r ? (lang === 'ar' ? r.nameAr : r.nameEn || r.nameAr) ?? '' : '');
}

function activeBadge(active: boolean, tr: (a: string, e: string) => string) {
  return active ? <Badge tone="ok">{tr('نشط', 'Active')}</Badge> : <Badge tone="muted">{tr('موقوف', 'Inactive')}</Badge>;
}

/* ---------------- departments ---------------- */

export function DepartmentsPage() {
  const { tr } = useApp();
  const name = useName();
  const departments = useDepartmentOptions();
  const employees = useEmployeeOptions();
  return (
    <ResourcePage<any>
      title={tr('الإدارات والأقسام', 'Departments')}
      endpoint="hr/records/departments"
      canDelete
      columns={[
        { key: 'code', header: tr('الكود', 'Code'), width: '100px', render: (r) => <span className="tree-code">{r.code}</span> },
        { key: 'name', header: tr('الاسم', 'Name'), render: (r) => name(r) },
        { key: 'parent', header: tr('تتبع', 'Parent'), render: (r) => r.parent?.nameAr ?? '—' },
        { key: 'count', header: tr('الموظفون', 'Employees'), align: 'center', render: (r) => r._count?.employees ?? 0 },
        { key: 'status', header: tr('الحالة', 'Status'), align: 'center', render: (r) => activeBadge(r.isActive, tr) },
      ]}
      fields={[
        { name: 'code', label: tr('الكود', 'Code'), required: true, hideInEdit: true, col: 'col-3' },
        { name: 'nameAr', label: tr('الاسم بالعربية', 'Arabic name'), required: true, col: 'col-5' },
        { name: 'nameEn', label: tr('الاسم بالإنجليزية', 'English name'), col: 'col-4' },
        { name: 'parentId', label: tr('تتبع إدارة', 'Parent department'), type: 'select', options: departments, col: 'col-4' },
        { name: 'managerId', label: tr('المدير', 'Manager'), type: 'select', options: employees, col: 'col-4' },
        { name: 'isActive', label: tr('نشط', 'Active'), type: 'checkbox', hideInCreate: true, col: 'col-4' },
      ]}
      createLabel={tr('إدارة جديدة', 'New department')}
    />
  );
}

/* ---------------- shifts ---------------- */

export function ShiftsPage() {
  const { tr } = useApp();
  const name = useName();
  return (
    <ResourcePage<any>
      title={tr('الورديات', 'Shifts')}
      endpoint="hr/records/shifts"
      canDelete
      columns={[
        { key: 'code', header: tr('الكود', 'Code'), width: '100px', render: (r) => <span className="tree-code">{r.code}</span> },
        { key: 'name', header: tr('الاسم', 'Name'), render: (r) => name(r) },
        { key: 'start', header: tr('البداية', 'Start'), align: 'center', render: (r) => <span dir="ltr">{r.startTime}</span> },
        { key: 'end', header: tr('النهاية', 'End'), align: 'center', render: (r) => <span dir="ltr">{r.endTime}</span> },
        { key: 'grace', header: tr('سماح التأخير (دقيقة)', 'Grace (min)'), align: 'center', render: (r) => r.graceMinutes },
        { key: 'count', header: tr('الموظفون', 'Employees'), align: 'center', render: (r) => r._count?.employees ?? 0 },
        { key: 'status', header: tr('الحالة', 'Status'), align: 'center', render: (r) => activeBadge(r.isActive, tr) },
      ]}
      fields={[
        { name: 'code', label: tr('الكود', 'Code'), required: true, hideInEdit: true, col: 'col-3' },
        { name: 'nameAr', label: tr('الاسم بالعربية', 'Arabic name'), required: true, col: 'col-5' },
        { name: 'nameEn', label: tr('الاسم بالإنجليزية', 'English name'), col: 'col-4' },
        { name: 'startTime', label: tr('بداية الوردية', 'Start time'), required: true, col: 'col-3', placeholder: '08:00' },
        { name: 'endTime', label: tr('نهاية الوردية', 'End time'), required: true, col: 'col-3', placeholder: '16:00' },
        { name: 'graceMinutes', label: tr('سماح التأخير (دقيقة)', 'Grace (min)'), type: 'number', defaultValue: '15', min: '0', col: 'col-3' },
        { name: 'isActive', label: tr('نشط', 'Active'), type: 'checkbox', hideInCreate: true, col: 'col-3' },
      ]}
      createLabel={tr('وردية جديدة', 'New shift')}
    />
  );
}

/* ---------------- fingerprint import ---------------- */

const IMPORT_CHUNK = 1000;
const TIME_ONLY = /^\d{1,2}:\d{2}(:\d{2})?$/;

/** Reads "code, datetime" lines (comma, semicolon or tab separated); a device export with separate date and time columns also works. */
export function parsePunchLines(text: string): { employeeCode: string; punchedAt: string }[] {
  const rows: { employeeCode: string; punchedAt: string }[] = [];
  for (const line of text.split(/\r?\n/)) {
    const parts = line.split(/[,;\t]/).map((p) => p.trim()).filter(Boolean);
    if (parts.length < 2 || !/^\d{4}-\d{2}-\d{2}/.test(parts[1])) continue;
    const punchedAt = parts[1].length === 10 && TIME_ONLY.test(parts[2] ?? '') ? `${parts[1]} ${parts[2]}` : parts[1];
    rows.push({ employeeCode: parts[0], punchedAt });
  }
  return rows;
}

interface ImportResult { received: number; imported: number; duplicates: number; invalid: number; unknownCodes: string[]; unknownRows: number }
interface ProcessResult { days: number; processed: number; late: number; absent: number; skipped: number; skippedDetails: { code: string; date: string; reason: string }[] }

export function FingerprintPage() {
  const { tr } = useApp();
  const toast = useToast();
  const [text, setText] = useState('');
  const [device, setDevice] = useState('');
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const [from, setFrom] = useState(`${today().slice(0, 7)}-01`);
  const [to, setTo] = useState(today());
  const [markAbsent, setMarkAbsent] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [processResult, setProcessResult] = useState<ProcessResult | null>(null);
  const [processError, setProcessError] = useState<string | null>(null);

  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const punches = usePaged<any>(`hr/punches${queryString({ page, pageSize: 50, q: q || undefined })}`);

  async function loadFile(file: File | undefined) {
    if (!file) return;
    setText(await file.text());
  }

  async function runImport() {
    const rows = parsePunchLines(text);
    if (!rows.length) {
      setImportError(tr('لا توجد أسطر صالحة. الصيغة: كود الموظف، التاريخ والوقت', 'No valid lines. Format: employee code, date and time'));
      return;
    }
    setImporting(true);
    setImportError(null);
    const total: ImportResult = { received: 0, imported: 0, duplicates: 0, invalid: 0, unknownCodes: [], unknownRows: 0 };
    try {
      for (let i = 0; i < rows.length; i += IMPORT_CHUNK) {
        const r = await post<ImportResult>('hr/punches/import', { rows: rows.slice(i, i + IMPORT_CHUNK), deviceName: device || undefined });
        total.received += r.received;
        total.imported += r.imported;
        total.duplicates += r.duplicates;
        total.invalid += r.invalid;
        total.unknownRows += r.unknownRows;
        total.unknownCodes = [...new Set([...total.unknownCodes, ...r.unknownCodes])];
      }
      setImportResult(total);
      toast.success(tr(`تم استيراد ${total.imported} بصمة`, `${total.imported} punches imported`));
      setText('');
      punches.reload();
    } catch (err) {
      setImportError((err as Error).message);
      setImportResult(total);
    } finally {
      setImporting(false);
    }
  }

  async function runProcess() {
    setProcessing(true);
    setProcessError(null);
    try {
      const r = await post<ProcessResult>('hr/punches/process', { from, to, markAbsent });
      setProcessResult(r);
      toast.success(tr(`تم تحديث حضور ${r.processed} يوم`, `${r.processed} attendance days updated`));
    } catch (err) {
      setProcessError((err as Error).message);
    } finally {
      setProcessing(false);
    }
  }

  return (
    <>
      <PageHeader title={tr('سحب البصمات', 'Fingerprint import')} />
      <Card style={{ marginBottom: 16 }}>
        <CardHead title={tr('استيراد من الجهاز', 'Import from device')} />
        <div className="form-grid" style={{ padding: 16 }}>
          <Field label={tr('الجهاز', 'Device')} className="col-4"><Input value={device} onChange={(e) => setDevice(e.target.value)} /></Field>
          <Field label={tr('ملف البصمات', 'Punch file')} className="col-8">
            <Input type="file" accept=".csv,.txt,.dat" onChange={(e) => loadFile(e.target.files?.[0])} />
          </Field>
          <Field label={tr('السجلات', 'Records')} className="col-12">
            <Textarea dir="ltr" rows={6} value={text} placeholder={'1001, 2026-12-01 08:03:00\n1001, 2026-12-01 16:10:00'} onChange={(e) => setText(e.target.value)} />
          </Field>
          <div className="col-12">
            <Button loading={importing} icon="upload" onClick={runImport} disabled={!text.trim()}>{tr('استيراد', 'Import')}</Button>
          </div>
          <ErrorNote error={importError} />
        </div>
        {importResult ? (
          <div style={{ padding: '0 16px 16px' }}>
            <SummaryStrip
              items={[
                { label: tr('المستلم', 'Received'), value: importResult.received },
                { label: tr('المستورد', 'Imported'), value: importResult.imported },
                { label: tr('مكرر', 'Duplicates'), value: importResult.duplicates },
                { label: tr('غير صالح', 'Invalid'), value: importResult.invalid },
                { label: tr('كود غير معروف', 'Unknown code'), value: importResult.unknownRows },
              ]}
            />
            {importResult.unknownCodes.length ? (
              <p dir="ltr" style={{ marginTop: 8 }}>{tr('أكواد غير موجودة:', 'Unknown codes:')} {importResult.unknownCodes.join(', ')}</p>
            ) : null}
          </div>
        ) : null}
      </Card>

      <Card style={{ marginBottom: 16 }}>
        <CardHead title={tr('تحويل البصمات إلى حضور', 'Convert punches to attendance')} />
        <div className="form-grid" style={{ padding: 16 }}>
          <Field label={tr('من', 'From')} className="col-3"><Input type="date" dir="ltr" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label={tr('إلى', 'To')} className="col-3"><Input type="date" dir="ltr" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          <div className="col-4" style={{ display: 'flex', alignItems: 'end' }}>
            <Check checked={markAbsent} onChange={setMarkAbsent} label={tr('تسجيل الغياب لمن لا توجد له بصمة', 'Mark absent when there is no punch')} />
          </div>
          <div className="col-2" style={{ display: 'flex', alignItems: 'end' }}>
            <Button loading={processing} icon="refresh" onClick={runProcess}>{tr('تحويل', 'Convert')}</Button>
          </div>
          <ErrorNote error={processError} />
        </div>
        {processResult ? (
          <div style={{ padding: '0 16px 16px' }}>
            <SummaryStrip
              items={[
                { label: tr('أيام بها بصمات', 'Days with punches'), value: processResult.days },
                { label: tr('تم تحديثها', 'Updated'), value: processResult.processed },
                { label: tr('متأخر', 'Late'), value: processResult.late },
                { label: tr('غياب مسجل', 'Marked absent'), value: processResult.absent },
                { label: tr('تم تخطيها', 'Skipped'), value: processResult.skipped },
              ]}
            />
            {processResult.skippedDetails.length ? (
              <DataTable<any>
                compact
                rows={processResult.skippedDetails}
                rowKey={(r, i) => `${r.code}-${r.date}-${i}`}
                columns={[
                  { key: 'code', header: tr('الكود', 'Code'), render: (r) => r.code },
                  { key: 'date', header: tr('التاريخ', 'Date'), render: (r) => r.date },
                  { key: 'reason', header: tr('السبب', 'Reason'), render: (r) => r.reason },
                ]}
              />
            ) : null}
          </div>
        ) : null}
      </Card>

      <Card>
        <CardHead title={tr('آخر البصمات', 'Recent punches')} />
        <div className="toolbar" style={{ padding: '0 16px' }}>
          <Input value={q} placeholder={tr('كود الموظف', 'Employee code')} dir="ltr" style={{ width: 200 }} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        </div>
        <ErrorNote error={punches.error} />
        {punches.loading && !punches.data ? <Loading /> : null}
        {punches.data ? (
          <>
            <DataTable<any>
              rows={punches.data.items}
              rowKey={(r) => r.id}
              columns={[
                { key: 'code', header: tr('الكود', 'Code'), width: '110px', render: (r) => <span className="tree-code">{r.employeeCode}</span> },
                { key: 'name', header: tr('الموظف', 'Employee'), render: (r) => r.employee?.nameAr ?? '—' },
                { key: 'at', header: tr('الوقت', 'Time'), render: (r) => <span dir="ltr">{String(r.punchedAt).replace('T', ' ').slice(0, 19)}</span> },
                { key: 'device', header: tr('الجهاز', 'Device'), render: (r) => r.deviceName ?? '—' },
              ]}
              empty={<EmptyState title={tr('لا توجد بصمات', 'No punches')} />}
            />
            <Pagination page={punches.data.page} pageSize={punches.data.pageSize} total={punches.data.total} onPage={setPage} />
          </>
        ) : null}
      </Card>
    </>
  );
}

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

/* ---------------- recruitment ---------------- */

export function VacanciesPage() {
  const { tr } = useApp();
  const departments = useDepartmentOptions();
  const statusOptions: Option[] = [
    { value: 'OPEN', label: tr('مفتوحة', 'Open') },
    { value: 'CLOSED', label: tr('مغلقة', 'Closed') },
  ];
  return (
    <ResourcePage<any>
      title={tr('الوظائف الشاغرة', 'Job vacancies')}
      endpoint="hr/records/vacancies"
      canDelete
      filters={[{ key: 'status', label: tr('الحالة', 'Status'), options: statusOptions }]}
      columns={[
        { key: 'title', header: tr('الوظيفة', 'Position'), render: (r) => r.title },
        { key: 'dept', header: tr('القسم', 'Department'), render: (r) => r.department?.nameAr ?? '—' },
        { key: 'openings', header: tr('العدد المطلوب', 'Openings'), align: 'center', render: (r) => r.openings },
        { key: 'applicants', header: tr('المتقدمون', 'Applicants'), align: 'center', render: (r) => r._count?.applicants ?? 0 },
        { key: 'opened', header: tr('تاريخ الفتح', 'Opened'), render: (r) => <DateText value={r.openedAt} /> },
        { key: 'status', header: tr('الحالة', 'Status'), align: 'center', render: (r) => (r.status === 'OPEN' ? <Badge tone="ok">{tr('مفتوحة', 'Open')}</Badge> : <Badge tone="muted">{tr('مغلقة', 'Closed')}</Badge>) },
      ]}
      fields={[
        { name: 'title', label: tr('المسمى الوظيفي', 'Position'), required: true, col: 'col-6' },
        { name: 'departmentId', label: tr('القسم', 'Department'), type: 'select', options: departments, col: 'col-3' },
        { name: 'openings', label: tr('العدد المطلوب', 'Openings'), type: 'number', defaultValue: '1', min: '1', col: 'col-3' },
        { name: 'status', label: tr('الحالة', 'Status'), type: 'select', options: statusOptions, defaultValue: 'OPEN', col: 'col-3' },
        { name: 'openedAt', label: tr('تاريخ الفتح', 'Opened on'), type: 'date', defaultValue: today(), col: 'col-3' },
        { name: 'description', label: tr('الوصف', 'Description'), type: 'textarea', col: 'col-12' },
      ]}
      createLabel={tr('وظيفة جديدة', 'New vacancy')}
    />
  );
}

const APPLICANT_TONE: Record<string, BadgeTone> = { NEW: 'info', INTERVIEW: 'warn', OFFER: 'primary', HIRED: 'ok', REJECTED: 'danger' };

function useShiftOptions(): Option[] {
  const { data } = useApi<{ items: { id: string; nameAr: string; startTime: string; endTime: string }[] }>('hr/records/shifts?pageSize=100');
  return useMemo(() => (data?.items ?? []).map((x) => ({ value: x.id, label: `${x.nameAr} (${x.startTime}-${x.endTime})` })), [data]);
}

function HireModal({ applicant, onClose, onDone }: { applicant: any; onClose: () => void; onDone: () => void }) {
  const { tr } = useApp();
  const toast = useToast();
  const departments = useDepartmentOptions();
  const shifts = useShiftOptions();
  const [form, setForm] = useState({
    code: '',
    hireDate: today(),
    baseSalary: '',
    jobTitle: applicant.vacancy?.title ?? '',
    departmentId: applicant.vacancy?.departmentId ?? '',
    shiftId: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = { code: form.code, hireDate: form.hireDate, baseSalary: form.baseSalary };
      if (form.jobTitle) payload.jobTitle = form.jobTitle;
      if (form.departmentId) payload.departmentId = form.departmentId;
      if (form.shiftId) payload.shiftId = form.shiftId;
      await post(`hr/applicants/${applicant.id}/hire`, payload);
      toast.success(tr('تم تعيين المتقدم وإنشاء ملف الموظف', 'Applicant hired and employee file created'));
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`${tr('تعيين', 'Hire')} ${applicant.nameAr}`}
      footer={
        <>
          <Button variant="ghost" type="button" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" form="hire-form" loading={busy} icon="save">{tr('تعيين', 'Hire')}</Button>
        </>
      }
    >
      <form id="hire-form" onSubmit={submit} className="form-grid">
        <Field label={tr('كود الموظف', 'Employee code')} required className="col-4"><Input dir="ltr" value={form.code} required onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
        <Field label={tr('تاريخ التعيين', 'Hire date')} required className="col-4"><Input type="date" dir="ltr" value={form.hireDate} required onChange={(e) => setForm({ ...form, hireDate: e.target.value })} /></Field>
        <Field label={tr('الراتب الأساسي', 'Base salary')} required className="col-4"><Input type="number" dir="ltr" min="0" step="0.01" value={form.baseSalary} required onChange={(e) => setForm({ ...form, baseSalary: e.target.value })} /></Field>
        <Field label={tr('المسمى الوظيفي', 'Job title')} className="col-4"><Input value={form.jobTitle} onChange={(e) => setForm({ ...form, jobTitle: e.target.value })} /></Field>
        <Field label={tr('القسم', 'Department')} className="col-4">
          <Select value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
            <option value="">—</option>
            {departments.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        </Field>
        <Field label={tr('الوردية', 'Shift')} className="col-4">
          <Select value={form.shiftId} onChange={(e) => setForm({ ...form, shiftId: e.target.value })}>
            <option value="">—</option>
            {shifts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        </Field>
        <ErrorNote error={error} />
      </form>
    </Modal>
  );
}

export function ApplicantsPage() {
  const { tr } = useApp();
  const [hiring, setHiring] = useState<any | null>(null);
  const [version, setVersion] = useState(0);
  const vacancies = useApi<{ items: { id: string; title: string }[] }>('hr/records/vacancies?pageSize=100');
  const vacancyOptions = useMemo(() => (vacancies.data?.items ?? []).map((v) => ({ value: v.id, label: v.title })), [vacancies.data]);
  const statusOptions: Option[] = [
    { value: 'NEW', label: tr('جديد', 'New') },
    { value: 'INTERVIEW', label: tr('مقابلة', 'Interview') },
    { value: 'OFFER', label: tr('عرض وظيفي', 'Offer') },
    { value: 'HIRED', label: tr('تم التعيين', 'Hired') },
    { value: 'REJECTED', label: tr('مرفوض', 'Rejected') },
  ];
  const statusLabel = (s: string) => statusOptions.find((o) => o.value === s)?.label ?? s;
  return (
    <>
    <ResourcePage<any>
      key={version}
      title={tr('المتقدمون', 'Applicants')}
      endpoint="hr/records/applicants"
      canDelete
      rowActions={(r) =>
        r.status === 'HIRED' || r.status === 'REJECTED' ? null : <IconButton icon="check-circle" title={tr('تعيين', 'Hire')} onClick={() => setHiring(r)} />
      }
      filters={[
        { key: 'vacancyId', label: tr('الوظيفة', 'Vacancy'), options: vacancyOptions },
        { key: 'status', label: tr('الحالة', 'Status'), options: statusOptions },
      ]}
      columns={[
        { key: 'name', header: tr('الاسم', 'Name'), render: (r) => r.nameAr },
        { key: 'vacancy', header: tr('الوظيفة', 'Vacancy'), render: (r) => r.vacancy?.title ?? '—' },
        { key: 'phone', header: tr('الهاتف', 'Phone'), render: (r) => <span dir="ltr">{r.phone ?? '—'}</span> },
        { key: 'applied', header: tr('تاريخ التقديم', 'Applied'), render: (r) => <DateText value={r.appliedAt} /> },
        { key: 'status', header: tr('الحالة', 'Status'), align: 'center', render: (r) => <Badge tone={APPLICANT_TONE[r.status] ?? 'muted'}>{statusLabel(r.status)}</Badge> },
      ]}
      fields={[
        { name: 'vacancyId', label: tr('الوظيفة', 'Vacancy'), type: 'select', required: true, hideInEdit: true, options: vacancyOptions, col: 'col-6' },
        { name: 'nameAr', label: tr('الاسم', 'Name'), required: true, col: 'col-6' },
        { name: 'phone', label: tr('الهاتف', 'Phone'), type: 'tel', col: 'col-4' },
        { name: 'email', label: tr('البريد الإلكتروني', 'Email'), type: 'email', col: 'col-4' },
        { name: 'status', label: tr('الحالة', 'Status'), type: 'select', options: statusOptions, defaultValue: 'NEW', col: 'col-4' },
        { name: 'notes', label: tr('ملاحظات', 'Notes'), type: 'textarea', col: 'col-12' },
      ]}
      createLabel={tr('متقدم جديد', 'New applicant')}
    />
    {hiring ? <HireModal applicant={hiring} onClose={() => setHiring(null)} onDone={() => { setHiring(null); setVersion((v) => v + 1); }} /> : null}
    </>
  );
}

/* ---------------- performance reviews ---------------- */

export function ReviewsPage() {
  const { tr } = useApp();
  const name = useName();
  const employees = useEmployeeOptions();
  return (
    <ResourcePage<any>
      title={tr('تقييمات الأداء', 'Performance reviews')}
      endpoint="hr/records/reviews"
      canDelete
      searchable={false}
      filters={[{ key: 'employeeId', label: tr('الموظف', 'Employee'), options: employees }]}
      columns={[
        { key: 'emp', header: tr('الموظف', 'Employee'), render: (r) => name(r.employee) },
        { key: 'period', header: tr('الفترة', 'Period'), render: (r) => <span dir="ltr">{r.period}</span> },
        { key: 'score', header: tr('الدرجة', 'Score'), align: 'center', render: (r) => <Badge tone={r.score >= 80 ? 'ok' : r.score >= 60 ? 'warn' : 'danger'}>{r.score}</Badge> },
        { key: 'date', header: tr('التاريخ', 'Date'), render: (r) => <DateText value={r.createdAt} /> },
      ]}
      fields={[
        { name: 'employeeId', label: tr('الموظف', 'Employee'), type: 'select', required: true, hideInEdit: true, options: employees, col: 'col-6' },
        { name: 'period', label: tr('الفترة', 'Period'), required: true, hideInEdit: true, placeholder: '2026-Q4', col: 'col-3' },
        { name: 'score', label: tr('الدرجة من 100', 'Score (0-100)'), type: 'number', required: true, min: '0', col: 'col-3' },
        { name: 'strengths', label: tr('نقاط القوة', 'Strengths'), type: 'textarea', col: 'col-6' },
        { name: 'improvements', label: tr('نقاط التحسين', 'Improvements'), type: 'textarea', col: 'col-6' },
      ]}
      createLabel={tr('تقييم جديد', 'New review')}
    />
  );
}

/* ---------------- promotions ---------------- */

export function PromotionsPage() {
  const { tr } = useApp();
  const toast = useToast();
  const me = useMe();
  const name = useName();
  const employees = useEmployeeOptions();
  const [version, setVersion] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function decide(id: string, approve: boolean) {
    setBusyId(id);
    try {
      await post(`hr/promotions/${id}/decide`, { approve });
      toast.success(approve ? tr('تم اعتماد الترقية', 'Promotion approved') : tr('تم رفض الترقية', 'Promotion rejected'));
      setVersion((v) => v + 1);
    } catch (err) {
      toast.failure((err as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  const statusTone = { PENDING: 'warn', APPROVED: 'ok', REJECTED: 'danger' } as const;
  const statusLabel = { PENDING: tr('بانتظار الاعتماد', 'Pending'), APPROVED: tr('معتمدة', 'Approved'), REJECTED: tr('مرفوضة', 'Rejected') } as const;

  return (
    <ResourcePage<any>
      key={version}
      title={tr('الترقيات', 'Promotions')}
      endpoint="hr/records/promotions"
      canEdit={false}
      canDelete
      searchable={false}
      filters={[{ key: 'status', label: tr('الحالة', 'Status'), options: Object.entries(statusLabel).map(([value, label]) => ({ value, label })) }]}
      columns={[
        { key: 'emp', header: tr('الموظف', 'Employee'), render: (r) => name(r.employee) },
        { key: 'title', header: tr('المسمى', 'Title'), render: (r) => `${r.fromTitle ?? '—'} ← ${r.toTitle}` },
        { key: 'old', header: tr('الراتب الحالي', 'Current salary'), align: 'end', render: (r) => <Money value={r.oldSalary} /> },
        { key: 'new', header: tr('الراتب الجديد', 'New salary'), align: 'end', render: (r) => <Money value={r.newSalary} bold /> },
        { key: 'eff', header: tr('تاريخ السريان', 'Effective'), render: (r) => <DateText value={r.effectiveDate} /> },
        { key: 'status', header: tr('الحالة', 'Status'), align: 'center', render: (r) => <Badge tone={statusTone[r.status as keyof typeof statusTone]}>{statusLabel[r.status as keyof typeof statusLabel]}</Badge> },
      ]}
      fields={[
        { name: 'employeeId', label: tr('الموظف', 'Employee'), type: 'select', required: true, options: employees, col: 'col-6' },
        { name: 'toTitle', label: tr('المسمى الجديد', 'New title'), required: true, col: 'col-6' },
        { name: 'newSalary', label: tr('الراتب الجديد', 'New salary'), type: 'money', required: true, col: 'col-4' },
        { name: 'effectiveDate', label: tr('تاريخ السريان', 'Effective date'), type: 'date', required: true, defaultValue: today(), col: 'col-4' },
        { name: 'reason', label: tr('السبب', 'Reason'), type: 'textarea', col: 'col-12' },
      ]}
      createLabel={tr('ترقية جديدة', 'New promotion')}
      rowActions={(r) =>
        r.status === 'PENDING' && can(me, 'hr:approve') ? (
          <>
            <IconButton icon="check" title={tr('اعتماد', 'Approve')} disabled={busyId === r.id} onClick={() => decide(r.id, true)} />
            <IconButton icon="x" title={tr('رفض', 'Reject')} disabled={busyId === r.id} onClick={() => decide(r.id, false)} />
          </>
        ) : null
      }
    />
  );
}

/* ---------------- employee documents ---------------- */

const DOC_TYPES = {
  NATIONAL_ID: ['بطاقة الهوية', 'National ID'],
  CONTRACT: ['عقد عمل', 'Contract'],
  PASSPORT: ['جواز سفر', 'Passport'],
  CERTIFICATE: ['شهادة', 'Certificate'],
  LICENSE: ['رخصة', 'License'],
  MEDICAL: ['تقرير طبي', 'Medical'],
  OTHER: ['أخرى', 'Other'],
} as const;

export function DocumentsPage() {
  const { tr } = useApp();
  const name = useName();
  const employees = useEmployeeOptions();
  const typeOptions: Option[] = Object.entries(DOC_TYPES).map(([value, [ar, en]]) => ({ value, label: tr(ar, en) }));
  const typeLabel = (t: string) => typeOptions.find((o) => o.value === t)?.label ?? t;

  function expiry(value: string | null) {
    if (!value) return '—';
    const days = Math.floor((new Date(value).getTime() - Date.now()) / 86_400_000);
    const tone = days < 0 ? 'danger' : days <= 30 ? 'warn' : 'muted';
    return <Badge tone={tone}><DateText value={value} /></Badge>;
  }

  return (
    <ResourcePage<any>
      title={tr('مستندات الموظفين', 'Employee documents')}
      endpoint="hr/records/documents"
      canDelete
      filters={[
        { key: 'employeeId', label: tr('الموظف', 'Employee'), options: employees },
        { key: 'type', label: tr('النوع', 'Type'), options: typeOptions },
      ]}
      columns={[
        { key: 'emp', header: tr('الموظف', 'Employee'), render: (r) => name(r.employee) },
        { key: 'type', header: tr('النوع', 'Type'), render: (r) => typeLabel(r.type) },
        { key: 'title', header: tr('العنوان', 'Title'), render: (r) => r.title },
        { key: 'number', header: tr('الرقم', 'Number'), render: (r) => <span dir="ltr">{r.number ?? '—'}</span> },
        { key: 'expiry', header: tr('تاريخ الانتهاء', 'Expires'), render: (r) => expiry(r.expiryDate) },
      ]}
      fields={[
        { name: 'employeeId', label: tr('الموظف', 'Employee'), type: 'select', required: true, hideInEdit: true, options: employees, col: 'col-6' },
        { name: 'type', label: tr('النوع', 'Type'), type: 'select', required: true, options: typeOptions, col: 'col-6' },
        { name: 'title', label: tr('العنوان', 'Title'), required: true, col: 'col-6' },
        { name: 'number', label: tr('الرقم', 'Number'), col: 'col-6' },
        { name: 'issueDate', label: tr('تاريخ الإصدار', 'Issued on'), type: 'date', col: 'col-6' },
        { name: 'expiryDate', label: tr('تاريخ الانتهاء', 'Expires on'), type: 'date', col: 'col-6' },
        { name: 'notes', label: tr('ملاحظات', 'Notes'), type: 'textarea', col: 'col-12' },
      ]}
      createLabel={tr('مستند جديد', 'New document')}
    />
  );
}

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
