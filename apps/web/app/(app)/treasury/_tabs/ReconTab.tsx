'use client';

import { useEffect, useState } from 'react';
import { useApp, useToast } from '@/components/Providers';
import { Button, Card, DataTable, DateText, EmptyState, ErrorNote, Field, Input, Loading, Money, Select } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { get, post } from '@/lib/api';
import { today } from '@/lib/format';
import type { FinAcc } from './types';

/* ---------------- reconciliation ---------------- */

export function ReconTab() {
  const { tr, lang } = useApp();
  const toast = useToast();
  const accounts = useApi<FinAcc[]>('financial-accounts');
  const [bankId, setBankId] = useState('');
  const [statementDate, setStatementDate] = useState(today());
  const [statementBalance, setStatementBalance] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<unknown[]>([]);

  const bankAccounts = (accounts.data ?? []).filter((a) => a.kind === 'BANK');
  const unrecon = useApi<{ items?: { id: string; entryDate: string; description: string; debit: string; credit: string }[] }>(bankId ? `banks/${bankId}/unreconciled?pageSize=200` : null);

  useEffect(() => {
    if (!bankId) { setHistory([]); return; }
    let stale = false;
    get<any>(`banks/${bankId}/reconciliations`).then((d) => { if (!stale) setHistory(Array.isArray(d) ? d : d?.items ?? []); }).catch((e: Error) => { if (!stale) { setHistory([]); toast.failure(e.message); } });
    return () => { stale = true; };
  }, [bankId]);

  function toggle(id: string) {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }

  async function submit() {
    setBusy(true); setError(null);
    try {
      await post(`banks/${bankId}/reconcile`, { statementDate, statementBalance, journalLineIds: [...selected] });
      toast.success(tr('تمت التسوية', 'Reconciliation completed'));
      setSelected(new Set());
      unrecon.reload();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <Card>
      <div className="form-grid" style={{ padding: 16 }}>
        <Field label={tr('الحساب البنكي', 'Bank account')} required className="col-4">
          <Select value={bankId} onChange={(e) => { setBankId(e.target.value); setSelected(new Set()); }}>
            <option value="">—</option>
            {bankAccounts.map((a) => <option key={a.id} value={a.id}>{a.code} · {lang === 'ar' ? a.nameAr : a.nameEn}</option>)}
          </Select>
        </Field>
        <Field label={tr('تاريخ كشف الحساب', 'Statement date')} required className="col-4">
          <Input type="date" dir="ltr" value={statementDate} onChange={(e) => setStatementDate(e.target.value)} />
        </Field>
        <Field label={tr('رصيد كشف الحساب', 'Statement balance')} required className="col-4">
          <Input type="number" step="0.01" dir="ltr" value={statementBalance} onChange={(e) => setStatementBalance(e.target.value)} />
        </Field>
      </div>
      {bankId ? (
        <>
          <div className="hint" style={{ padding: '0 16px 8px' }}>
            {tr('حدّد بنود دفتر اليومية غير المسوّاة. يجب أن يساوي مجموعها فرق رصيد كشف الحساب.', 'Select unreconciled journal lines. Their sum must equal the statement balance difference.')}
          </div>
          <ErrorNote error={error} />
          {unrecon.loading && !unrecon.data ? <Loading /> : null}
          {(unrecon.data?.items ?? []).length ? (
            <DataTable<{ id: string; entryDate: string; description: string; debit: string; credit: string }>
              rows={unrecon.data?.items ?? []}
              rowKey={(r) => r.id}
              columns={[
                { key: 'sel', header: '', width: '40px', render: (r) => <input type="checkbox" checked={selected.has(r.id)} onChange={() => toggle(r.id)} /> },
                { key: 'date', header: tr('التاريخ', 'Date'), render: (r) => <DateText value={r.entryDate} /> },
                { key: 'desc', header: tr('البيان', 'Description'), render: (r) => r.description },
                { key: 'debit', header: tr('مدين', 'Debit'), align: 'end', render: (r) => <Money value={r.debit} /> },
                { key: 'credit', header: tr('دائن', 'Credit'), align: 'end', render: (r) => <Money value={r.credit} /> },
              ]}
              empty={<EmptyState title={tr('لا توجد بنود غير مسوّاة', 'No unreconciled items')} />}
            />
          ) : (
            <div className="empty">{tr('لا توجد بنود غير مسوّاة', 'No unreconciled items')}</div>
          )}
          <div className="page-actions" style={{ padding: 16, justifyContent: 'flex-end' }}>
            <span className="muted">{tr('المحدّد', 'Selected')}: {selected.size}</span>
            <Button loading={busy} disabled={selected.size === 0 || !statementBalance} onClick={submit}>{tr('تسوية', 'Reconcile')}</Button>
          </div>
          {history.length ? (
            <>
              <div className="section-title" style={{ padding: '0 16px' }}>{tr('التسويات السابقة', 'Previous reconciliations')}</div>
              <DataTable<any>
                rows={history}
                rowKey={(r, i) => String(r.id ?? i)}
                columns={[
                  { key: 'date', header: tr('التاريخ', 'Date'), render: (r) => <DateText value={r.statementDate ?? r.date} /> },
                  { key: 'balance', header: tr('الرصيد', 'Balance'), align: 'end', render: (r) => <Money value={r.statementBalance ?? r.balance} /> },
                ]}
                empty={<EmptyState />}
              />
            </>
          ) : null}
        </>
      ) : (
        <div className="empty" style={{ padding: 40 }}>{tr('اختر حسابًا بنكيًا', 'Choose a bank account')}</div>
      )}
    </Card>
  );
}
