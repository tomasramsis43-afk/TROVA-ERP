'use client';

import React, { useMemo, useState } from 'react';
import { useApp, useToast } from '@/components/Providers';
import { Button, ErrorNote, Field, IconButton, Input, Modal, Money, Select, Textarea } from '@/components/ui';
import { ProductLite, ProductPicker } from '@/components/ProductPicker';
import { CustomerPicker, CustomerRef } from '@/components/crm/shared';
import { CustomerFilter, FilterModel } from '@/components/filters/shared';
import { localDay } from '@/components/visit-plans/shared';
import { post, uuid } from '@/lib/api';
import { can, useApi, useArray, useMe } from '@/lib/hooks';
import { useMoneyAccounts } from './ContractDetailModal';
import { ContractDetail, ContractKind, name } from './shared';

interface Line { key: string; product: ProductLite | null; quantity: string; unitPrice: string }
interface Warehouse { id: string; nameAr: string; nameEn: string | null }

const addMonth = (d: string) => {
  const [y, m, day] = d.split('-').map(Number);
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(day, last))).toISOString().slice(0, 10);
};

/** A new contract: a filter sold on equal monthly installments, or a maintenance contract on an installed filter. */
export function NewContractModal({ customer: fixed, onClose, onCreated }: { customer?: CustomerRef; onClose: () => void; onCreated: (c: ContractDetail) => void }) {
  const { tr, lang } = useApp();
  const toast = useToast();
  const me = useMe();
  const { accounts, reps } = useMoneyAccounts();
  const wh = useApi<{ items?: Warehouse[] } | Warehouse[]>('warehouses').data;
  const warehouses = Array.isArray(wh) ? wh : wh?.items ?? [];
  const models = useArray<FilterModel>('filters/models').data ?? [];

  const [key] = useState(uuid);
  const [kind, setKind] = useState<ContractKind>('DEVICE_SALE');
  const [customer, setCustomer] = useState<CustomerRef | null>(fixed ?? null);
  const [repId, setRepId] = useState('');
  const [commissionRate, setCommissionRate] = useState('');
  const [contractDate, setContractDate] = useState(localDay());
  const [months, setMonths] = useState('12');
  const [firstDue, setFirstDue] = useState('');
  const [downPayment, setDownPayment] = useState('');
  const [downAccountId, setDownAccountId] = useState('');
  const [note, setNote] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [lines, setLines] = useState<Line[]>([{ key: uuid(), product: null, quantity: '1', unitPrice: '' }]);
  const [modelId, setModelId] = useState('');
  const [override, setOverride] = useState('');
  const [totalValue, setTotalValue] = useState('');
  const [filterId, setFilterId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const customerFilters = useArray<CustomerFilter>(kind === 'MAINTENANCE' && customer ? `filters/customers/${customer.id}` : null).data ?? [];
  const activeFilters = customerFilters.filter((f) => f.isActive);

  const total = useMemo(
    () => (kind === 'DEVICE_SALE' ? lines.reduce((s, l) => s + Number(l.quantity || 0) * Number(l.unitPrice || l.product?.retailPrice || 0), 0) : Number(totalValue || 0)),
    [kind, lines, totalValue],
  );
  const financed = Math.max(0, total - Number(downPayment || 0));
  const monthly = Number(months) > 0 ? financed / Number(months) : 0;
  const setLine = (k: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === k ? { ...l, ...patch } : l)));

  const save = async () => {
    setError(null);
    if (!customer) return setError(tr('اختر العميل', 'Choose the customer'));
    if (Number(downPayment) > 0 && !downAccountId) return setError(tr('اختر الخزينة اللي استلمت المقدم', 'Choose where the down payment went'));
    const base = {
      idempotencyKey: key,
      kind,
      customerId: customer.id,
      origin: repId ? 'TECHNICIAN' : 'COMPANY',
      originRepresentativeId: repId || undefined,
      contractDate,
      months: Number(months),
      firstDueDate: firstDue || undefined,
      downPayment: downPayment || undefined,
      downPaymentAccountId: Number(downPayment) > 0 ? downAccountId : undefined,
      commissionRate: repId && commissionRate !== '' ? commissionRate : undefined,
      note: note || undefined,
    };
    let body: Record<string, unknown>;
    if (kind === 'DEVICE_SALE') {
      const picked = lines.filter((l) => l.product);
      if (!warehouseId) return setError(tr('اختر المخزن اللي هيخرج منه الفلتر', 'Choose the warehouse'));
      if (picked.length === 0) return setError(tr('أضف صنفًا واحدًا على الأقل', 'Add at least one item'));
      body = {
        ...base,
        warehouseId,
        lines: picked.map((l) => ({ productId: l.product!.id, quantity: l.quantity, unitPrice: l.unitPrice || undefined })),
        installFilterModelId: modelId || undefined,
        creditOverrideReason: override || undefined,
      };
    } else {
      if (!(Number(totalValue) > 0)) return setError(tr('اكتب قيمة العقد', 'Enter the contract value'));
      if (!filterId) return setError(tr('اختر الفلتر اللي العقد بيصينه', 'Choose the filter the contract covers'));
      body = { ...base, totalValue, customerFilterId: filterId };
    }
    setBusy(true);
    try {
      const c = await post<ContractDetail>('contracts', body);
      toast.success(tr(`تم إنشاء العقد #${c.number}`, `Contract #${c.number} created`));
      onCreated(c);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open size="xl" onClose={onClose} title={tr('عقد جديد', 'New contract')}
      footer={<><Button variant="ghost" onClick={onClose} disabled={busy}>{tr('إلغاء', 'Cancel')}</Button><Button icon="check" onClick={() => void save()} loading={busy}>{tr('إنشاء العقد', 'Create contract')}</Button></>}>
      <ErrorNote error={error} />
      <div className="segmented" role="radiogroup" aria-label={tr('نوع العقد', 'Contract type')}>
        {(['DEVICE_SALE', 'MAINTENANCE'] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} className={kind === k ? 'active' : undefined} onClick={() => setKind(k)}>
            {k === 'DEVICE_SALE' ? tr('بيع فلتر بالتقسيط', 'Filter on installments') : tr('عقد صيانة', 'Maintenance contract')}
          </button>
        ))}
      </div>
      <div className="form-grid mt-16">
        <Field className="col-6" label={tr('العميل', 'Customer')} required>
          {fixed ? <Input value={name(fixed, lang)} disabled /> : <CustomerPicker value={customer} onChange={setCustomer} />}
        </Field>
        <Field className="col-3" label={tr('تاريخ العقد', 'Contract date')}><Input type="date" value={contractDate} onChange={(e) => setContractDate(e.target.value)} /></Field>
        <Field className="col-3" label={tr('عن طريق', 'Brought by')}>
          <Select value={repId} onChange={(e) => setRepId(e.target.value)}>
            <option value="">{tr('الشركة', 'The company')}</option>
            {reps.map((r) => <option key={r.id} value={r.id}>{tr('الفني', 'Technician')} {name(r, lang)}</option>)}
          </Select>
        </Field>
      </div>

      {kind === 'DEVICE_SALE' ? (
        <>
          <div className="form-grid">
            <Field className="col-4" label={tr('يخرج من مخزن', 'From warehouse')} required>
              <Select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
                <option value="">{tr('اختر المخزن', 'Choose warehouse')}</option>
                {warehouses.map((w) => <option key={w.id} value={w.id}>{name(w, lang)}</option>)}
              </Select>
            </Field>
            <Field className="col-4" label={tr('سجّل الفلتر المركب', 'Record the installed filter')} hint={tr('يبدأ جدول تغيير الشمع من تاريخ العقد', 'Starts the cartridge schedule on the contract date')}>
              <Select value={modelId} onChange={(e) => setModelId(e.target.value)}>
                <option value="">{tr('لا', 'No')}</option>
                {models.filter((m) => m.isActive).map((m) => <option key={m.id} value={m.id}>{name(m, lang)}</option>)}
              </Select>
            </Field>
          </div>
          <div className="contract-lines">
            {lines.map((l) => (
              <div key={l.key} className="contract-line">
                <div className="grow"><ProductPicker value={l.product} onPick={(p) => setLine(l.key, { product: p, unitPrice: p?.retailPrice ?? '' })} /></div>
                <Input aria-label={tr('الكمية', 'Quantity')} inputMode="decimal" value={l.quantity} onChange={(e) => setLine(l.key, { quantity: e.target.value })} className="qty" />
                <Input aria-label={tr('السعر', 'Price')} inputMode="decimal" value={l.unitPrice} onChange={(e) => setLine(l.key, { unitPrice: e.target.value })} className="price" />
                <IconButton icon="trash" title={tr('حذف السطر', 'Remove line')} danger onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : ls))} />
              </div>
            ))}
            <Button variant="ghost" size="sm" icon="plus" onClick={() => setLines((ls) => [...ls, { key: uuid(), product: null, quantity: '1', unitPrice: '' }])}>{tr('صنف آخر (شمع، حامل...)', 'Another item')}</Button>
          </div>
        </>
      ) : (
        <div className="form-grid">
          <Field className="col-6" label={tr('الفلتر', 'Filter')} required hint={customer && activeFilters.length === 0 ? tr('العميل ده مالوش فلتر مسجل. سجله من ملف العميل الأول.', 'This customer has no recorded filter. Add it on the customer file first.') : undefined}>
            <Select value={filterId} onChange={(e) => setFilterId(e.target.value)} disabled={!customer}>
              <option value="">{tr('اختر الفلتر', 'Choose filter')}</option>
              {activeFilters.map((f) => <option key={f.id} value={f.id}>{name(f.model, lang)}{f.serialNo ? ` · ${f.serialNo}` : ''}</option>)}
            </Select>
          </Field>
          <Field className="col-3" label={tr('قيمة العقد', 'Contract value')} required><Input inputMode="decimal" value={totalValue} onChange={(e) => setTotalValue(e.target.value)} /></Field>
        </div>
      )}

      <div className="form-grid">
        <Field className="col-3" label={tr('عدد الشهور', 'Months')}><Input type="number" min={1} max={120} value={months} onChange={(e) => setMonths(e.target.value)} /></Field>
        <Field className="col-3" label={tr('أول قسط', 'First installment')} hint={tr('افتراضيًا بعد شهر من العقد', 'Defaults to a month after the contract')}><Input type="date" value={firstDue} placeholder={addMonth(contractDate)} onChange={(e) => setFirstDue(e.target.value)} /></Field>
        <Field className="col-3" label={tr('المقدم', 'Down payment')}><Input inputMode="decimal" value={downPayment} onChange={(e) => setDownPayment(e.target.value)} /></Field>
        {Number(downPayment) > 0 ? (
          <Field className="col-3" label={tr('المقدم دخل في', 'Down payment into')}>
            <Select value={downAccountId} onChange={(e) => setDownAccountId(e.target.value)}>
              <option value="">{tr('اختر', 'Choose')}</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} · {lang === 'ar' ? a.nameAr : a.nameEn || a.nameAr}</option>)}
            </Select>
          </Field>
        ) : null}
        {repId ? (
          <Field className="col-3" label={tr('عمولة الفني %', 'Commission %')} hint={tr('فاضي = النسبة الافتراضية من الإعدادات', 'Empty = the default from settings')}>
            <Input inputMode="decimal" value={commissionRate} onChange={(e) => setCommissionRate(e.target.value)} />
          </Field>
        ) : null}
        {kind === 'DEVICE_SALE' && can(me, 'sales:override_credit_limit') ? (
          <Field className="col-6" label={tr('سبب تجاوز حد الائتمان (لو لزم)', 'Credit limit override reason (if needed)')}><Input value={override} onChange={(e) => setOverride(e.target.value)} /></Field>
        ) : null}
        <Field className="col-12" label={tr('ملاحظة', 'Note')}><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>

      <div className="contract-preview" aria-live="polite">
        <span>{tr('القيمة', 'Value')} <Money value={total.toFixed(2)} bold /></span>
        <span>{tr('المقدم', 'Down')} <Money value={Number(downPayment || 0).toFixed(2)} /></span>
        <span>{tr('الباقي على أقساط', 'On installments')} <Money value={financed.toFixed(2)} /></span>
        <span>{tr(`${months || 0} قسط متساوي حوالي`, `${months || 0} equal installments of about`)} <Money value={monthly.toFixed(2)} bold /></span>
      </div>
      {kind === 'MAINTENANCE' ? <p className="muted">{tr('زيارات الصيانة تتحدد تلقائيًا من مواعيد تغيير مراحل الفلتر خلال مدة العقد، وقيمة العقد تتحول لمبيعات مع كل زيارة تتنفذ.', 'Maintenance visits are planned from the filter stages\' change dates over the contract, and its value turns into sales as each visit is done.')}</p> : null}
    </Modal>
  );
}
