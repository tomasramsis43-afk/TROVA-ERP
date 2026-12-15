'use client';

import React, { useEffect, useState } from 'react';
import { useApp, useConfirm, useToast } from '@/components/Providers';
import { Badge, Button, Card, DataTable, StatCard, DateText, EmptyState, ErrorNote, Field, IconButton, Input, Loading, Modal, Money, Select } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { del, patch, post } from '@/lib/api';
import { queryString } from '@/lib/format';
import { CompanyProfile, printReportDocument } from '@/components/PrintTemplates';
import type { FinAcc, CashStmtRow } from './types';

function CashboxStatementModal({ account, onClose }: { account: FinAcc; onClose: () => void }) {
  const { tr, lang } = useApp();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const company = useApi<CompanyProfile>('company-profile');
  const qs = queryString({ from, to });
  const stmt = useApi<{ openingBalance: string; closingBalance: string; rows: CashStmtRow[] }>(
    `financial-accounts/${account.id}/statement${qs}`,
  );
  const accName = lang === 'ar' ? account.nameAr : account.nameEn;

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={`${tr('كشف حساب', 'Account statement')}: ${account.code} · ${accName}`}
      footer={
        <>
          <Button
            variant="ghost"
            icon="print"
            disabled={!stmt.data}
            onClick={() =>
              stmt.data &&
              printReportDocument(
                {
                  title: `${tr('كشف حساب الخزينة / البنك', 'Cashbox / Bank Statement')}: ${account.code} · ${accName}`,
                  subtitle: `${from || '—'} → ${to || '—'}`,
                  summary: [
                    { label: tr('الرصيد الافتتاحي', 'Opening'), value: stmt.data.openingBalance },
                    { label: tr('الرصيد الختامي', 'Closing'), value: stmt.data.closingBalance },
                  ],
                  columns: [
                    { header: tr('التاريخ والوقت', 'Date & Time') },
                    { header: tr('القيد', 'Entry') },
                    { header: tr('المصدر', 'Source') },
                    { header: tr('البيان', 'Description') },
                    { header: tr('وارد (مدين)', 'In (Debit)'), align: 'end' },
                    { header: tr('منصرف (دائن)', 'Out (Credit)'), align: 'end' },
                    { header: tr('الرصيد', 'Balance'), align: 'end' },
                  ],
                  rows: stmt.data.rows.map((r) => [
                    new Date(r.createdAt).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-GB', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }),
                    `#${r.entryNumber}`,
                    r.source,
                    r.description,
                    r.debit,
                    r.credit,
                    r.balance,
                  ]),
                },
                company.data,
                lang,
              )
            }
          >
            {tr('طباعة الكشف', 'Print statement')}
          </Button>
          <Button variant="ghost" onClick={onClose}>{tr('إغلاق', 'Close')}</Button>
        </>
      }
    >
      <div className="toolbar" style={{ marginBottom: 12 }}>
        <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: 155 }} dir="ltr" />
        <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 155 }} dir="ltr" />
        <div className="spacer" />
        {stmt.data ? (
          <span className="muted">
            {tr('الافتتاحي', 'Opening')}: <Money value={stmt.data.openingBalance} /> · {tr('الختامي', 'Closing')}:{' '}
            <Money value={stmt.data.closingBalance} bold />
          </span>
        ) : null}
      </div>
      <ErrorNote error={stmt.error} />
      {stmt.loading && !stmt.data ? <Loading /> : null}
      {stmt.data ? (
        <DataTable<CashStmtRow>
          rows={stmt.data.rows}
          rowKey={(r) => `${r.entryId}-${r.entryNumber}-${r.balance}`}
          columns={[
            { key: 'date', header: tr('التاريخ والوقت', 'Date & Time'), width: '160px', render: (r) => <DateText value={r.createdAt} time /> },
            { key: 'no', header: tr('القيد', 'Entry'), width: '80px', render: (r) => <span className="mono">#{r.entryNumber}</span> },
            { key: 'src', header: tr('المصدر', 'Source'), width: '130px', render: (r) => <Badge>{r.source}</Badge> },
            { key: 'desc', header: tr('البيان', 'Description'), render: (r) => r.description },
            { key: 'debit', header: tr('وارد', 'In'), align: 'end', render: (r) => <Money value={r.debit} /> },
            { key: 'credit', header: tr('منصرف', 'Out'), align: 'end', render: (r) => <Money value={r.credit} /> },
            { key: 'bal', header: tr('الرصيد', 'Balance'), align: 'end', render: (r) => <Money value={r.balance} bold /> },
          ]}
          empty={<EmptyState title={tr('لا توجد حركات في هذه الفترة', 'No movements in this period')} />}
        />
      ) : null}
    </Modal>
  );
}

/* ---------------- accounts ---------------- */

export function AccountsTab() {
  const { tr, lang } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, error, loading, reload } = useApi<FinAcc[]>('financial-accounts');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<FinAcc | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [statementAcc, setStatementAcc] = useState<FinAcc | null>(null);
  const [form, setForm] = useState({ code: '', kind: 'CASHBOX', nameAr: '', nameEn: '', bankName: '', accountNumber: '', openingBalance: '', openingDate: '' });
  const [busy, setBusy] = useState(false);
  const [ferr, setFerr] = useState<string | null>(null);

  useEffect(() => {
    if (creating && !editing) {
      setForm({ code: '', kind: 'CASHBOX', nameAr: '', nameEn: '', bankName: '', accountNumber: '', openingBalance: '', openingDate: '' });
    }
    if (editing) {
      setForm({
        code: editing.code,
        kind: editing.kind,
        nameAr: editing.nameAr,
        nameEn: editing.nameEn,
        bankName: editing.bankName ?? '',
        accountNumber: editing.accountNumber ?? '',
        openingBalance: '',
        openingDate: '',
      });
    }
  }, [creating, editing]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setFerr(null);
    try {
      if (editing) {
        await patch(`financial-accounts/${editing.id}`, {
          nameAr: form.nameAr,
          nameEn: form.nameEn,
          bankName: form.bankName,
          accountNumber: form.accountNumber,
        });
      } else {
        const payload: Record<string, unknown> = { code: form.code, kind: form.kind, nameAr: form.nameAr, nameEn: form.nameEn };
        if (form.bankName) payload.bankName = form.bankName;
        if (form.accountNumber) payload.accountNumber = form.accountNumber;
        if (form.openingBalance) payload.openingBalance = form.openingBalance;
        if (form.openingDate) payload.openingDate = form.openingDate;
        await post('financial-accounts', payload);
      }
      toast.success(tr('تم حفظ الحساب', 'Account saved'));
      setCreating(false);
      setEditing(null);
      reload();
    } catch (err) { setFerr((err as Error).message); }
    finally { setBusy(false); }
  }

  async function remove(acc: FinAcc) {
    const ok = await confirm({
      title: tr('حذف الحساب', 'Delete account'),
      message: tr(
        `سيتم حذف «${acc.nameAr}» إن كان رصيده صفرًا وليس له حركات، وإلا فسيتم إيقافه للحفاظ على الحركات المحاسبية.`,
        `"${acc.nameAr}" is deleted when its balance is zero and it has no movements; otherwise it is deactivated so the accounting history stays intact.`,
      ),
      confirmLabel: tr('حذف', 'Delete'),
      danger: true,
    });
    if (!ok) return;
    setDeletingId(acc.id);
    try {
      const res = await del<{ deleted: boolean; deactivated: boolean }>(`financial-accounts/${acc.id}`);
      if (res?.deactivated) toast.notify(tr('الحساب مستخدم، تم إيقافه بدلًا من الحذف', 'The account is in use and was deactivated instead'), 'info');
      else toast.success(tr('تم حذف الحساب', 'Account deleted'));
      reload();
    } catch (err) { toast.failure((err as Error).message); }
    finally { setDeletingId(null); }
  }

  const sumKind = (kind?: FinAcc['kind']) =>
    ((data ?? []).filter((a) => !kind || a.kind === kind).reduce((t, a) => t + Math.round(Number(a.balance) * 100), 0) / 100).toFixed(2);

  return (
    <>
      {data ? (
        <div className="kpi-grid">
          <StatCard label={tr('أرصدة الخزائن', 'Cashbox balances')} value={<Money value={sumKind('CASHBOX')} />} icon="coins" hint={tr('إجمالي رصيد الخزائن', 'Total cashboxes')} />
          <StatCard label={tr('أرصدة البنوك', 'Bank balances')} value={<Money value={sumKind('BANK')} />} icon="bank" tone="info" hint={tr('إجمالي رصيد البنوك', 'Total bank accounts')} />
          <StatCard label={tr('إجمالي الرصيد المتبقي', 'Total remaining balance')} value={<Money value={sumKind()} />} icon="coins" hint={tr('الخزائن + البنوك', 'Cashboxes + banks')} />
        </div>
      ) : null}
      <div className="page-actions" style={{ marginBottom: 12, justifyContent: 'flex-end' }}>
        <Button icon="plus" onClick={() => { setEditing(null); setCreating(true); }}>{tr('حساب جديد', 'New account')}</Button>
      </div>
      <Card>
        <ErrorNote error={error} />
        {loading && !data ? <Loading /> : null}
        {data ? (
          <DataTable<FinAcc>
            rows={data}
            rowKey={(r) => r.id}
            onRowClick={(r) => setStatementAcc(r)}
            columns={[
              { key: 'code', header: tr('الكود', 'Code'), width: '110px', render: (r) => <span className="tree-code">{r.code}</span> },
              { key: 'name', header: tr('الاسم', 'Name'), render: (r) => (lang === 'ar' ? r.nameAr : r.nameEn) },
              { key: 'kind', header: tr('النوع', 'Type'), render: (r) => <Badge tone={r.kind === 'BANK' ? 'info' : 'ok'}>{r.kind === 'BANK' ? tr('بنك', 'Bank') : tr('خزينة', 'Cashbox')}</Badge> },
              { key: 'bank', header: tr('البنك / الرقم', 'Bank / number'), render: (r) => r.bankName ? `${r.bankName} · ${r.accountNumber ?? ''}` : '—' },
              { key: 'balance', header: tr('الرصيد', 'Balance'), align: 'end', render: (r) => <Money value={r.balance} bold /> },
              {
                key: 'actions',
                header: '',
                align: 'end',
                width: '1%',
                render: (r) => (
                  <div className="row-actions" onClick={(e) => e.stopPropagation()}>
                    <Button size="sm" variant="ghost" onClick={() => setStatementAcc(r)}>{tr('كشف حساب', 'Statement')}</Button>
                    <IconButton icon="edit" title={tr('تعديل', 'Edit')} onClick={() => { setEditing(r); setCreating(true); }} />
                    <IconButton icon="trash" danger title={tr('حذف', 'Delete')} disabled={deletingId === r.id} onClick={() => remove(r)} />
                  </div>
                ),
              },
            ]}
            empty={<EmptyState title={tr('لا توجد حسابات', 'No accounts')} />}
          />
        ) : null}
      </Card>
      <Modal
        open={creating}
        onClose={() => { setCreating(false); setEditing(null); }}
        title={editing ? tr('تعديل حساب خزينة / بنك', 'Edit cash/bank account') : tr('حساب خزينة / بنك جديد', 'New cash/bank account')}
        footer={
          <>
            <Button variant="ghost" onClick={() => { setCreating(false); setEditing(null); }}>{tr('إلغاء', 'Cancel')}</Button>
            <Button type="submit" form="acc-form" loading={busy} icon="save">{tr('حفظ', 'Save')}</Button>
          </>
        }
      >
        <form id="acc-form" onSubmit={submit}>
          <div className="form-grid">
            <Field label={tr('الكود', 'Code')} required className="col-4"><Input value={form.code} required disabled={Boolean(editing)} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
            <Field label={tr('النوع', 'Type')} required className="col-4">
              <Select value={form.kind} disabled={Boolean(editing)} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                <option value="CASHBOX">{tr('خزينة', 'Cashbox')}</option>
                <option value="BANK">{tr('بنك', 'Bank')}</option>
              </Select>
            </Field>
            <Field label={tr('الاسم بالعربية', 'Arabic name')} required className="col-4"><Input value={form.nameAr} required onChange={(e) => setForm({ ...form, nameAr: e.target.value })} /></Field>
            <Field label={tr('الاسم بالإنجليزية', 'English name')} required className="col-4"><Input value={form.nameEn} required onChange={(e) => setForm({ ...form, nameEn: e.target.value })} /></Field>
            {form.kind === 'BANK' ? (
              <>
                <Field label={tr('اسم البنك', 'Bank name')} className="col-4"><Input value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} /></Field>
                <Field label={tr('رقم الحساب', 'Account number')} className="col-4"><Input value={form.accountNumber} onChange={(e) => setForm({ ...form, accountNumber: e.target.value })} dir="ltr" /></Field>
              </>
            ) : null}
            {editing ? null : (
              <>
                <Field label={tr('رصيد افتتاحي', 'Opening balance')} className="col-4"><Input type="number" min="0" step="0.01" dir="ltr" value={form.openingBalance} onChange={(e) => setForm({ ...form, openingBalance: e.target.value })} /></Field>
                <Field label={tr('تاريخ الافتتاح', 'Opening date')} className="col-4"><Input type="date" dir="ltr" value={form.openingDate} onChange={(e) => setForm({ ...form, openingDate: e.target.value })} /></Field>
              </>
            )}
          </div>
          <ErrorNote error={ferr} />
        </form>
      </Modal>
      {statementAcc ? <CashboxStatementModal account={statementAcc} onClose={() => setStatementAcc(null)} /> : null}
    </>
  );
}
