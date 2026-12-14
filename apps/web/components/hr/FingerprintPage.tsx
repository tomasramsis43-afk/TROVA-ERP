'use client';

import { useState } from 'react';
import { useApp, useToast } from '@/components/Providers';
import { Button, Card, Check, CardHead, DataTable, EmptyState, ErrorNote, Field, Input, Loading, PageHeader, Pagination, SummaryStrip, Textarea } from '@/components/ui';
import { usePaged } from '@/lib/hooks';
import { post } from '@/lib/api';
import { queryString, today } from '@/lib/format';
import type { ImportResult, ProcessResult } from './types';
import { TIME_ONLY } from './shared';

/* ---------------- fingerprint import ---------------- */

const IMPORT_CHUNK = 1000;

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
