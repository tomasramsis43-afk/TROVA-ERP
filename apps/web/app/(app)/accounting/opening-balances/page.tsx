'use client';

import React, { useMemo, useState } from 'react';
import { useApp, useToast } from '@/components/Providers';
import { Button, Card, ErrorNote, Field, Input, PageHeader, Select } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { post, uuid } from '@/lib/api';
import { today } from '@/lib/format';

interface Party { id: string; code: string; nameAr: string; nameEn?: string }
interface PartyList { items: Party[] }

type PartyType = 'CUSTOMER' | 'SUPPLIER';

interface Line {
  key: string;
  partyType: PartyType;
  partyId: string;
  amount: string;
}

function emptyLine(type: PartyType = 'CUSTOMER'): Line {
  return { key: uuid(), partyType: type, partyId: '', amount: '' };
}

export default function OpeningBalancesPage() {
  const { tr, lang } = useApp();
  const toast = useToast();
  const customers = useApi<PartyList>('customers?pageSize=100');
  const suppliers = useApi<PartyList>('suppliers?pageSize=100');
  const [date, setDate] = useState(today());
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<Line[]>([emptyLine('CUSTOMER')]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const partiesByType = useMemo(() => ({
    CUSTOMER: customers.data?.items ?? [],
    SUPPLIER: suppliers.data?.items ?? [],
  }), [customers.data, suppliers.data]);

  const label = (p: Party) => `${p.code} · ${lang === 'ar' ? p.nameAr : p.nameEn ?? p.nameAr}`;

  const customerTotal = useMemo(
    () => lines.filter((l) => l.partyType === 'CUSTOMER').reduce((a, l) => a + (Number(l.amount) || 0), 0),
    [lines],
  );
  const supplierTotal = useMemo(
    () => lines.filter((l) => l.partyType === 'SUPPLIER').reduce((a, l) => a + (Number(l.amount) || 0), 0),
    [lines],
  );

  function setLine(key: string, patch: Partial<Line>) {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  function addLine(type: PartyType) {
    setLines((ls) => [...ls, emptyLine(type)]);
  }

  function removeLine(key: string) {
    setLines((ls) => (ls.length > 1 ? ls.filter((l) => l.key !== key) : ls));
  }

  async function submit() {
    const payloadLines = lines
      .filter((l) => l.partyId && Number(l.amount) > 0)
      .map((l) => ({ partyType: l.partyType, partyId: l.partyId, amount: l.amount }));

    if (!payloadLines.length) {
      setError(tr('أدخل رصيدًا واحدًا على الأقل', 'Enter at least one balance'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await post('accounting/opening-balances', { date, note: note || undefined, idempotencyKey: uuid(), lines: payloadLines });
      toast.success(tr('تم ترحيل الأرصدة الافتتاحية', 'Opening balances posted'));
      setLines([emptyLine('CUSTOMER')]);
      setNote('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title={tr('الأرصدة الافتتاحية', 'Opening balances')}
        sub={tr('ترحيل أرصدة العملاء والموردين كقيد متوازن يظهر في كشوفات الأطراف', 'Post customer and supplier balances as a balanced entry visible in party statements')}
      />
      <Card>
        <div style={{ padding: 16, display: 'grid', gap: 16 }}>
          <div className="form-grid">
            <Field label={tr('التاريخ', 'Date')} className="col-3">
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label={tr('ملاحظة', 'Note')} className="col-6">
              <Input value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>

          <div className="section-title">{tr('السطور', 'Lines')}</div>
          {lines.map((line) => (
            <div key={line.key} className="form-grid" style={{ alignItems: 'end' }}>
              <Field label={tr('النوع', 'Type')} className="col-3">
                <Select
                  value={line.partyType}
                  onChange={(e) => setLine(line.key, { partyType: e.target.value as PartyType, partyId: '' })}
                >
                  <option value="CUSTOMER">{tr('عميل (مدين)', 'Customer (debit)')}</option>
                  <option value="SUPPLIER">{tr('مورد (دائن)', 'Supplier (credit)')}</option>
                </Select>
              </Field>
              <Field label={tr('الطرف', 'Party')} className="col-4">
                <Select value={line.partyId} onChange={(e) => setLine(line.key, { partyId: e.target.value })}>
                  <option value="">{tr('اختر', 'Choose')}</option>
                  {partiesByType[line.partyType].map((p) => (
                    <option key={p.id} value={p.id}>{label(p)}</option>
                  ))}
                </Select>
              </Field>
              <Field label={tr('المبلغ', 'Amount')} className="col-3">
                <Input inputMode="decimal" value={line.amount} onChange={(e) => setLine(line.key, { amount: e.target.value })} placeholder="0.00" />
              </Field>
              <div className="col-2" style={{ paddingBottom: 4 }}>
                <Button variant="ghost" size="sm" icon="trash" type="button" disabled={lines.length <= 1} onClick={() => removeLine(line.key)}>
                  {tr('حذف', 'Remove')}
                </Button>
              </div>
            </div>
          ))}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Button variant="ghost" size="sm" icon="plus" type="button" onClick={() => addLine('CUSTOMER')}>
              {tr('إضافة عميل', 'Add customer')}
            </Button>
            <Button variant="ghost" size="sm" icon="plus" type="button" onClick={() => addLine('SUPPLIER')}>
              {tr('إضافة مورد', 'Add supplier')}
            </Button>
          </div>

          <div className="form-grid">
            <Field label={tr('إجمالي العملاء (مدين)', 'Customers total (debit)')} className="col-3">
              <Input value={customerTotal.toFixed(2)} readOnly />
            </Field>
            <Field label={tr('إجمالي الموردين (دائن)', 'Suppliers total (credit)')} className="col-3">
              <Input value={supplierTotal.toFixed(2)} readOnly />
            </Field>
          </div>

          <ErrorNote error={error || customers.error || suppliers.error} />
          <div><Button loading={busy} onClick={submit} icon="check">{tr('ترحيل الأرصدة', 'Post balances')}</Button></div>
        </div>
      </Card>
    </>
  );
}
