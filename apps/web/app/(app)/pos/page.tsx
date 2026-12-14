'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useApp, useToast } from '@/components/Providers';
import { Badge, Button, Card, DataTable, EmptyState, ErrorNote, Field, Input, Loading, Money, PageHeader, Qty, Select } from '@/components/ui';
import { useApi, useDebounced } from '@/lib/hooks';
import { get, post, uuid } from '@/lib/api';
import { queryString, today } from '@/lib/format';
import { CompanyProfile, printInvoiceDocument } from '@/components/PrintTemplates';

interface Product { id: string; code: string; nameAr: string; nameEn: string; retailPrice: string; wholesalePrice: string; baseUnitId: string }
interface Warehouse { id: string; code: string; nameAr: string; nameEn: string; isActive: boolean }
interface FinAcc { id: string; code: string; kind: 'CASHBOX' | 'BANK'; nameAr: string; nameEn: string; isActive: boolean }
interface Customer { id: string; code: string; nameAr: string; nameEn: string | null }
interface CartLine { product: Product; qty: number; price: number; discount: number }

export default function PosPage() {
  const { tr, lang } = useApp();
  const toast = useToast();

  const warehouses = useApi<Warehouse[]>('warehouses?pageSize=100');
  const accounts = useApi<FinAcc[]>('financial-accounts');
  const company = useApi<CompanyProfile>('company-profile');

  const [warehouseId, setWarehouseId] = useState('');
  const [cashboxId, setCashboxId] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [priceList, setPriceList] = useState<'RETAIL' | 'WHOLESALE'>('RETAIL');
  const [applyVat, setApplyVat] = useState(true);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search, 200);
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<Product[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [actionError, setActionError] = useState('');
  const [printWarning, setPrintWarning] = useState('');

  const customers = useApi<{ items: Customer[] }>('customers?pageSize=100');

  useEffect(() => {
    if (warehouses.data && !warehouseId) {
      const first = warehouses.data.find((w) => w.isActive) ?? warehouses.data[0];
      if (first) setWarehouseId(first.id);
    }
  }, [warehouses.data, warehouseId]);

  useEffect(() => {
    if (accounts.data && !cashboxId) {
      const first = accounts.data.find((a) => a.isActive && a.kind === 'CASHBOX') ?? accounts.data.find((a) => a.isActive);
      if (first) setCashboxId(first.id);
    }
  }, [accounts.data, cashboxId]);

  useEffect(() => {
    setApplyVat(Boolean(company.data?.vatEnabled));
  }, [company.data]);

  useEffect(() => {
    if (!debounced.trim()) { setResults([]); setSearchError(''); return; }
    let cancelled = false;
    setSearching(true);
    (async () => {
      try {
        const res = await get<Product[]>(`products${queryString({ q: debounced.trim(), pageSize: 20, active: 'true' })}`);
        if (!cancelled) { setResults(Array.isArray(res) ? res : (res as any)?.items ?? []); setSearchError(''); }
      } catch (e) {
        if (!cancelled) { setResults([]); setSearchError((e as Error).message || tr('تعذّر البحث عن الأصناف', 'Product search failed')); }
      } finally {
        if (!cancelled) setSearching(false);
      }
    })();
    return () => { cancelled = true; };
  }, [debounced]);

  const subtotal = cart.reduce((a, c) => a + c.qty * c.price, 0);
  const discountTotal = cart.reduce((a, c) => a + c.discount, 0);
  const net = subtotal - discountTotal;
  const vatRate = company.data?.vatRate && company.data.vatRate > 0 ? company.data.vatRate : 0.14;
  const vat = applyVat ? net * vatRate : 0;
  const total = net + vat;

  function addToCart(p: Product) {
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.product.id === p.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
        return next;
      }
      const price = Number(priceList === 'WHOLESALE' ? p.wholesalePrice : p.retailPrice);
      return [...prev, { product: p, qty: 1, price, discount: 0 }];
    });
    setSearch('');
    setResults([]);
  }

  function updateLine(i: number, patch: Partial<CartLine>) {
    setCart((prev) => prev.map((c, idx) => (idx === i ? { ...c, ...patch } : c)));
  }

  function removeLine(i: number) {
    setCart((prev) => prev.filter((_, idx) => idx !== i));
  }

  async function submit() {
    if (!cart.length || !warehouseId) {
      setActionError(tr('أضف أصنافًا واختر مخزنًا قبل الحفظ.', 'Add products and select a warehouse before saving.'));
      return;
    }
    setActionError('');
    setPrintWarning('');
    setSubmitting(true);
    try {
      const payload = {
        idempotencyKey: uuid(),
        invoiceDate: today(),
        paymentKind: 'CASH',
        customerId: customerId || undefined,
        warehouseId,
        financialAccountId: cashboxId || undefined,
        applyVat,
        priceList,
        lines: cart.map((c) => ({
          productId: c.product.id,
          quantity: String(c.qty),
          unitPrice: String(c.price),
          discount: c.discount ? String(c.discount) : undefined,
        })),
        note: 'POS',
      };
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const { enqueue } = await import('@/lib/offlineQueue');
        await enqueue({ method: 'POST', url: '/api/proxy/sales/invoices', body: payload });
        toast.success(tr('تم حفظ الفاتورة محليًا — سيتم المزامنة عند عودة الاتصال', 'Invoice saved offline — will sync when online'));
        setCart([]);
        setSearch('');
        return;
      }
      const res: any = await post('sales/invoices', payload);
      toast.success(tr('تم حفظ الفاتورة', 'Invoice saved'));
      // print receipt
      try {
        const inv = await get<any>(`sales/invoices/${res.id}`);
        const party = inv?.customer;
        printInvoiceDocument(
          {
            number: inv.number,
            kind: inv.kind,
            side: 'sales',
            invoiceDate: inv.invoiceDate,
            createdAt: inv.createdAt,
            paymentKind: inv.paymentKind,
            status: inv.status,
            subtotal: inv.subtotal,
            discountTotal: inv.discountTotal,
            vatTotal: inv.vatTotal,
            total: inv.total,
            note: inv.note,
            partyName: party ? `${party.code} · ${party.nameAr}` : undefined,
            cashboxName: inv.financialAccount ? (lang === 'ar' ? inv.financialAccount.nameAr : inv.financialAccount.nameEn ?? inv.financialAccount.nameAr) : undefined,
            lines: (inv.lines ?? []).map((l: any) => ({
              code: l.product?.code ?? l.productId.slice(0, 8),
              name: l.product ? (lang === 'ar' ? l.product.nameAr : l.product.nameEn ?? l.product.nameAr) : l.productId.slice(0, 8),
              warehouse: l.warehouse ? (lang === 'ar' ? l.warehouse.nameAr : l.warehouse.nameEn ?? l.warehouse.nameAr) : undefined,
              qty: l.enteredQty,
              unitPrice: l.unitPrice,
              discount: l.discount,
              lineNet: l.lineNet,
            })),
          },
          company.data,
          'receipt',
          lang,
        );
      } catch {
        // The invoice is saved; only receipt rendering failed. Keep the user informed.
        setPrintWarning(tr('تم حفظ الفاتورة، لكن تعذّر طباعة الإيصال.', 'Invoice saved, but receipt printing failed.'));
      }
      setCart([]);
      setSearch('');
    } catch (err) {
      setActionError((err as Error).message || tr('تعذّر حفظ الفاتورة', 'Could not save the invoice'));
      toast.failure((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  const nameOf = (p: Product) => (lang === 'ar' ? p.nameAr : p.nameEn || p.nameAr);

  return (
    <>
      <PageHeader title={tr('نقطة البيع (POS)', 'Point of sale (POS)')} sub={tr('فوترة سريعة بالباركود', 'Fast barcode invoicing')} />
      <div className="pos-grid" style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 16, alignItems: 'start' }}>
        <Card>
          <div style={{ padding: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Input
              autoFocus
              placeholder={tr('امسح الباركود أو ابحث بالاسم/الكود…', 'Scan barcode or search name/code…')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ flex: 1, minWidth: 240 }}
            />
            <Select value={priceList} onChange={(e) => setPriceList(e.target.value as 'RETAIL' | 'WHOLESALE')} style={{ width: 130 }}>
              <option value="RETAIL">{tr('تجزئة', 'Retail')}</option>
              <option value="WHOLESALE">{tr('جملة', 'Wholesale')}</option>
            </Select>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input type="checkbox" checked={applyVat} onChange={(e) => setApplyVat(e.target.checked)} />
              {tr('ضريبة', 'VAT')}
            </label>
          </div>
          {searching ? <Loading /> : null}
          {results.length > 0 ? (
            <div style={{ maxHeight: 260, overflow: 'auto', borderTop: '1px solid var(--line)' }}>
              {results.map((p) => (
                <button
                  key={p.id}
                  onClick={() => addToCart(p)}
                  style={{ display: 'flex', width: '100%', justifyContent: 'space-between', padding: '8px 12px', border: 0, borderBottom: '1px solid var(--line)', background: 'transparent', cursor: 'pointer', textAlign: 'start' }}
                >
                  <span><span className="tree-code" style={{ marginInlineEnd: 6 }}>{p.code}</span>{nameOf(p)}</span>
                  <Money value={priceList === 'WHOLESALE' ? p.wholesalePrice : p.retailPrice} />
                </button>
              ))}
            </div>
          ) : null}
          {debounced.trim() && !searching && results.length === 0 ? (
            <div style={{ padding: 12 }} className="muted">{tr('لا توجد نتائج', 'No results')}</div>
          ) : null}
        </Card>

        <Card>
          <div style={{ padding: 12, display: 'grid', gap: 8 }}>
            <Field label={tr('المخزن', 'Warehouse')}>
              <Select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
                {(warehouses.data ?? []).filter((w) => w.isActive).map((w) => <option key={w.id} value={w.id}>{w.code} · {lang === 'ar' ? w.nameAr : w.nameEn}</option>)}
              </Select>
            </Field>
            <Field label={tr('الخزنة', 'Cashbox')}>
              <Select value={cashboxId} onChange={(e) => setCashboxId(e.target.value)}>
                {(accounts.data ?? []).filter((a) => a.isActive).map((a) => <option key={a.id} value={a.id}>{a.code} · {lang === 'ar' ? a.nameAr : a.nameEn}</option>)}
              </Select>
            </Field>
            <Field label={tr('العميل (اختياري)', 'Customer (optional)')}>
              <Select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                <option value="">{tr('عميل نقدي', 'Cash walk-in')}</option>
                {(customers.data?.items ?? []).map((c) => <option key={c.id} value={c.id}>{c.code} · {lang === 'ar' ? c.nameAr : c.nameEn || c.nameAr}</option>)}
              </Select>
            </Field>
          </div>
        </Card>
      </div>

      <Card className="mt-16">
        {cart.length === 0 ? (
          <EmptyState title={tr('السلة فارغة', 'Cart is empty')} sub={tr('ابحث عن صنف وأضفه', 'Search and add a product')} />
        ) : (
          <DataTable<CartLine>
            rows={cart}
            rowKey={(_, i) => String(i)}
            columns={[
              { key: 'code', header: tr('الكود', 'Code'), width: '110px', render: (c) => <span className="tree-code">{c.product.code}</span> },
              { key: 'name', header: tr('الصنف', 'Product'), render: (c) => nameOf(c.product) },
              { key: 'qty', header: tr('الكمية', 'Qty'), align: 'end', render: (c, i) => <Input type="number" min="0.0001" step="0.0001" value={c.qty} style={{ width: 90 }} onChange={(e) => updateLine(i, { qty: Number(e.target.value) || 0 })} /> },
              { key: 'price', header: tr('السعر', 'Price'), align: 'end', render: (c, i) => <Input type="number" min="0" step="0.0001" value={c.price} style={{ width: 100 }} onChange={(e) => updateLine(i, { price: Number(e.target.value) || 0 })} /> },
              { key: 'disc', header: tr('الخصم', 'Discount'), align: 'end', render: (c, i) => <Input type="number" min="0" step="0.01" value={c.discount} style={{ width: 90 }} onChange={(e) => updateLine(i, { discount: Number(e.target.value) || 0 })} /> },
              { key: 'net', header: tr('الصافي', 'Net'), align: 'end', render: (c) => <Money value={(c.qty * c.price - c.discount).toFixed(2)} bold /> },
              { key: 'del', header: '', align: 'end', render: (_, i) => <Button size="sm" variant="danger-ghost" icon="trash" onClick={() => removeLine(i)}>{tr('حذف', 'Delete')}</Button> },
            ]}
            empty={<EmptyState title={tr('فارغة', 'Empty')} />}
          />
        )}
        <div style={{ padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
            <span>{tr('المجموع', 'Subtotal')}: <Money value={subtotal.toFixed(2)} /></span>
            <span>{tr('الخصم', 'Discount')}: <Money value={discountTotal.toFixed(2)} /></span>
            <span>{tr('الضريبة', 'VAT')}: <Money value={vat.toFixed(2)} /></span>
            <span style={{ fontWeight: 700 }}>{tr('الإجمالي', 'Total')}: <Money value={total.toFixed(2)} bold /></span>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Button variant="ghost" icon="trash" onClick={() => setCart([])} disabled={!cart.length}>{tr('تفريغ', 'Clear')}</Button>
            <Button icon="save" loading={submitting} disabled={!cart.length || !warehouseId} onClick={submit}>{tr('حفظ وطباعة', 'Save & print')}</Button>
          </div>
        </div>
        <ErrorNote error={searchError || actionError || printWarning} />
      </Card>
      <style>{`@media (max-width: 1000px){ .pos-grid { grid-template-columns: 1fr !important; } }`}</style>
    </>
  );
}
