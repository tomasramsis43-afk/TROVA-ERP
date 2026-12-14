'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useApp, useToast } from '@/components/Providers';
import {
  Badge,
  Button,
  Card,
  DataTable,
  DateText,
  DetailGrid,
  EmptyState,
  ErrorNote,
  Field,
  IconButton,
  Input,
  Loading,
  Modal,
  Money,
  PageHeader,
  Pagination,
  Qty,
  Select,
  SummaryStrip,
  Tabs,
  Textarea,
} from '@/components/ui';
import { useApi, useDebounced, usePaged, useMe, can, useUrlParam } from '@/lib/hooks';
import { get, post, uuid } from '@/lib/api';
import { queryString, today } from '@/lib/format';
import { ProductPicker, ProductLite } from './ProductPicker';
import { CompanyProfile, printInvoiceDocument } from './PrintTemplates';

type Side = 'sales' | 'purchases';

interface PartyRef { code: string; nameAr: string }
interface NamedRef { id: string; code: string; nameAr: string; nameEn?: string }
interface InvoiceLine {
  id: string;
  productId: string;
  warehouseId?: string | null;
  unitId: string | null;
  enteredQty: string;
  baseQty: string;
  unitPrice: string;
  discount: string;
  lineNet: string;
  unitCost: string;
  product?: NamedRef;
  warehouse?: NamedRef | null;
}
interface Invoice {
  id: string;
  number: number;
  kind: 'SALE' | 'PURCHASE' | 'RETURN';
  invoiceDate: string;
  createdAt?: string;
  paymentKind: 'CASH' | 'CREDIT';
  status: 'POSTED' | 'CANCELLED';
  subtotal: string;
  discountTotal: string;
  vatTotal: string;
  total: string;
  paidAmount?: string;
  shippingCost?: string;
  note: string | null;
  cancelReason?: string | null;
  customer?: PartyRef | null;
  supplier?: PartyRef | null;
  financialAccount?: NamedRef | null;
  lines?: InvoiceLine[];
  representativeId?: string | null;
  warehouseId?: string;
  etaUuid?: string | null;
  etaStatus?: string | null;
  etaSubmittedAt?: string;
}

type Collection = 'PAID' | 'PARTIAL' | 'UNPAID';

/** Collection state at posting time: cash is paid in full; credit is paid by the up-front part. */
function collectionOf(inv: { paymentKind: 'CASH' | 'CREDIT'; total: string; paidAmount?: string }): Collection {
  const total = Number(inv.total);
  const paid = inv.paymentKind === 'CASH' ? total : Number(inv.paidAmount ?? 0);
  if (paid >= total - 0.004) return 'PAID';
  return paid > 0 ? 'PARTIAL' : 'UNPAID';
}

interface FinAccOption { id: string; code: string; kind: 'CASHBOX' | 'BANK'; nameAr: string; nameEn: string; isActive: boolean }

interface Option { id: string; nameAr: string; nameEn?: string; code?: string }

export function InvoicePage({ side }: { side: Side }) {
  const { tr, lang } = useApp();
  const me = useMe();
  const isSales = side === 'sales';
  const [tab, setTab] = useState<'main' | 'return'>('main');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [partyId, setPartyId] = useState('');
  const [creating, setCreating] = useState<'SALE' | 'RETURN' | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Invoice | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  // Deep link from quick search: /sales?id=<invoiceId> opens that invoice.
  const initialDetailId = useUrlParam('id');
  useEffect(() => {
    if (initialDetailId) setDetailId(initialDetailId);
  }, [initialDetailId]);

  const parties = useApi<{ items: Option[] }>(`${isSales ? 'customers' : 'suppliers'}?pageSize=100`);
  const kind = tab === 'main' ? (isSales ? 'SALE' : 'PURCHASE') : 'RETURN';

  const path = useMemo(
    () =>
      `${side}/invoices${queryString({
        page,
        pageSize,
        kind,
        status,
        from,
        to,
        ...(isSales ? { customerId: partyId } : { supplierId: partyId }),
      })}`,
    [side, page, pageSize, kind, status, from, to, partyId, isSales],
  );
  const { data, error, loading, reload } = usePaged<Invoice>(path);
  useEffect(() => setPage(1), [tab, status, from, to, partyId]);
  useEffect(() => {
    if (refreshKey) reload();
  }, [refreshKey]); // eslint-disable-line

  function changed() {
    setCreating(null);
    setDetailId(null);
    setRefreshKey((n) => n + 1);
  }

  return (
    <>
      <PageHeader
        title={isSales ? tr('المبيعات', 'Sales') : tr('المشتريات', 'Purchases')}
        sub={
          isSales
            ? tr('فواتير البيع والمرتجعات مع الترحيل المحاسبي التلقائي', 'Sales invoices and returns with automatic posting')
            : tr('فواتير الشراء والمرتجعات وتكلفة المخزون', 'Purchase invoices, returns and landed cost')
        }
      >
        <Button icon="plus" onClick={() => setCreating('SALE')}>
          {isSales ? tr('فاتورة بيع', 'Sales invoice') : tr('فاتورة شراء', 'Purchase invoice')}
        </Button>
        <Link href={`/${side}/orders`} className="btn ghost">{isSales ? tr('عروض وأوامر البيع', 'Quotes & orders') : tr('أوامر الشراء', 'Purchase orders')}</Link>
        <Button variant="ghost" icon="transfer" onClick={() => setCreating('RETURN')}>
          {tr('مرتجع', 'Return')}
        </Button>
      </PageHeader>

      <Card>
        <div style={{ padding: '0 16px' }}>
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'main', label: isSales ? tr('فواتير البيع', 'Sales invoices') : tr('فواتير الشراء', 'Purchase invoices') },
              { id: 'return', label: tr('المرتجعات', 'Returns') },
            ]}
          />
        </div>
        <div className="toolbar" style={{ padding: '12px 16px 0' }}>
          <Select value={partyId} onChange={(e) => setPartyId(e.target.value)} style={{ width: 'auto', minWidth: 190 }}>
            <option value="">{isSales ? tr('كل العملاء', 'All customers') : tr('كل الموردين', 'All suppliers')}</option>
            {(parties.data?.items ?? []).map((p) => (
              <option key={p.id} value={p.id}>{p.code} · {p.nameAr}</option>
            ))}
          </Select>
          <Select value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: 'auto', minWidth: 130 }}>
            <option value="">{tr('كل الحالات', 'All statuses')}</option>
            <option value="POSTED">{tr('مرحّل', 'Posted')}</option>
            <option value="CANCELLED">{tr('ملغي', 'Cancelled')}</option>
          </Select>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: 150 }} dir="ltr" />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 150 }} dir="ltr" />
          <div className="spacer" />
          {data ? (
            <span className="muted">
              {tr('الإجمالي', 'Total')}: <Money value={data.items.filter((i) => i.status === 'POSTED').reduce((a, i) => a + Number(i.total), 0).toFixed(2)} bold />
            </span>
          ) : null}
        </div>
        <ErrorNote error={error} />
        {loading && !data ? <Loading /> : null}
        {data ? (
          <>
            <DataTable<Invoice>
              rows={data.items}
              rowKey={(r) => r.id}
              onRowClick={(r) => setDetailId(r.id)}
              columns={[
                { key: 'number', header: tr('رقم المستند', 'Document'), width: '110px', render: (r) => <span className="mono fw-600">#{r.number}</span> },
                { key: 'date', header: tr('التاريخ', 'Date'), render: (r) => <DateText value={r.invoiceDate} />, width: '110px' },
                {
                  key: 'party',
                  header: isSales ? tr('العميل', 'Customer') : tr('المورد', 'Supplier'),
                  render: (r) => {
                    const p = isSales ? r.customer : r.supplier;
                    return p ? (
                      <div>
                        <div className="fw-600">{p.nameAr}</div>
                        <div className="muted" style={{ fontSize: 12 }}>{p.code}</div>
                      </div>
                    ) : <span className="muted">{tr('بيع نقدي', 'Cash sale')}</span>;
                  },
                },
                {
                  key: 'pay',
                  header: tr('السداد', 'Payment'),
                  render: (r) => (r.paymentKind === 'CASH' ? <Badge tone="ok">{tr('نقدي', 'Cash')}</Badge> : <Badge tone="warn">{tr('آجل', 'Credit')}</Badge>),
                },
                ...(isSales && tab === 'main'
                  ? [
                      {
                        key: 'collection',
                        header: tr('التحصيل', 'Collection'),
                        render: (r: Invoice) => {
                          const c = collectionOf(r);
                          return c === 'PAID' ? <Badge tone="ok">{tr('مدفوعة بالكامل', 'Paid')}</Badge> : c === 'PARTIAL' ? <Badge tone="warn">{tr('مدفوعة جزئياً', 'Partly paid')}</Badge> : <Badge tone="danger">{tr('غير مدفوعة', 'Unpaid')}</Badge>;
                        },
                      },
                    ]
                  : []),
                { key: 'total', header: tr('الإجمالي', 'Total'), align: 'end', render: (r) => <Money value={r.total} bold /> },
                {
                  key: 'status',
                  header: tr('الحالة', 'Status'),
                  align: 'center',
                  render: (r) =>
                    r.status === 'POSTED' ? <Badge tone="ok">{tr('مرحّل', 'Posted')}</Badge> : <Badge tone="danger">{tr('ملغي', 'Cancelled')}</Badge>,
                },
                {
                  key: 'actions',
                  header: '',
                  align: 'end',
                  width: '1%',
                  render: (r) => (
                    <div className="row-actions" onClick={(e) => e.stopPropagation()}>
                      {r.status === 'POSTED' && can(me, `${side}:cancel`) ? (
                        <IconButton icon="x" danger title={tr('إلغاء المستند', 'Cancel document')} onClick={() => setCancelTarget(r)} />
                      ) : null}
                    </div>
                  ),
                },
              ]}
              empty={<EmptyState title={tr('لا توجد مستندات', 'No documents')} sub={tr('أنشئ أول فاتورة', 'Create your first invoice')} />}
            />
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} />
          </>
        ) : null}
      </Card>

      <InvoiceForm
        side={side}
        kind={creating === 'RETURN' ? 'RETURN' : isSales ? 'SALE' : 'PURCHASE'}
        open={Boolean(creating)}
        onClose={() => setCreating(null)}
        onSaved={changed}
      />

      {detailId ? (
        <InvoiceDetailModal side={side} id={detailId} onClose={() => setDetailId(null)} onChanged={changed} />
      ) : null}

      <CancelModal
        side={side}
        invoice={cancelTarget}
        onClose={() => setCancelTarget(null)}
        onDone={changed}
      />
    </>
  );
}

/* ------------------------------------------------------------------ form */

interface DraftLine {
  key: string;
  product: ProductLite | null;
  warehouseId: string;
  unitId: string;
  qty: string;
  price: string;
  priceTouched: boolean;
  discount: string;
  batchNo: string;
  expiryDate: string;
}

function emptyLine(warehouseId = ''): DraftLine {
  return { key: uuid(), product: null, warehouseId, unitId: '', qty: '1', price: '', priceTouched: false, discount: '0', batchNo: '', expiryDate: '' };
}

function InvoiceForm({
  side,
  kind,
  open,
  onClose,
  onSaved,
}: {
  side: Side;
  kind: 'SALE' | 'PURCHASE' | 'RETURN';
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { tr, lang } = useApp();
  const toast = useToast();
  const me = useMe();
  const isSales = side === 'sales';
  const isReturn = kind === 'RETURN';

  const parties = useApi<{ items: Option[] }>(`${isSales ? 'customers' : 'suppliers'}?pageSize=100`);
  const warehouses = useApi<Option[]>('warehouses');
  const finAccounts = useApi<FinAccOption[]>('financial-accounts');
  const companyProfile = useApi<CompanyProfile>('company-profile');
  const reps = useApi<{ items: Option[] }>(isSales ? 'representatives?pageSize=100' : null);
  const [repDetail, setRepDetail] = useState<{ vehicle?: { warehouseId: string } | null } | null>(null);

  const [date, setDate] = useState(today());
  const [partyId, setPartyId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [paymentKind, setPaymentKind] = useState<'CASH' | 'CREDIT'>('CASH');
  const [financialAccountId, setFinancialAccountId] = useState('');
  const [paidAmount, setPaidAmount] = useState('');
  const [customerPos, setCustomerPos] = useState<{ balance: string; creditLimit: string } | null>(null);
  const [stock, setStock] = useState<Record<string, Record<string, number>>>({});
  const [applyVat, setApplyVat] = useState(false);
  const [priceList, setPriceList] = useState<'RETAIL' | 'WHOLESALE'>('RETAIL');
  const [representativeId, setRepresentativeId] = useState('');
  const [note, setNote] = useState('');
  const [creditOverrideReason, setCreditOverrideReason] = useState('');
  const [negativeStockReason, setNegativeStockReason] = useState('');
  const [supplierRef, setSupplierRef] = useState('');
  const [shippingCost, setShippingCost] = useState('');
  const [currency, setCurrency] = useState('EGP');
  const [exchangeRate, setExchangeRate] = useState('1');
  const [originalInvoiceId, setOriginalInvoiceId] = useState('');
  const [condition, setCondition] = useState<'GOOD' | 'DAMAGED'>('GOOD');
  const [lines, setLines] = useState<DraftLine[]>([emptyLine()]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const activeCashAccounts = useMemo(
    () => (finAccounts.data ?? []).filter((a) => a.isActive).sort((a, b) => (a.kind === 'CASHBOX' ? -1 : 1) - (b.kind === 'CASHBOX' ? -1 : 1)),
    [finAccounts.data],
  );

  useEffect(() => {
    if (!open) return;
    setDate(today());
    setPartyId('');
    const firstWh = (warehouses.data ?? [])[0]?.id ?? '';
    setWarehouseId(firstWh);
    setPaymentKind('CASH');
    const firstCash = activeCashAccounts.find((a) => a.kind === 'CASHBOX')?.id ?? activeCashAccounts[0]?.id ?? '';
    setFinancialAccountId(firstCash);
    setPaidAmount('');
    setCustomerPos(null);
    setStock({});
    setApplyVat(Boolean(companyProfile.data?.vatEnabled));
    setPriceList('RETAIL');
    setRepresentativeId('');
    setNote('');
    setCreditOverrideReason('');
    setNegativeStockReason('');
    setSupplierRef('');
    setShippingCost('');
    setCurrency('EGP');
    setExchangeRate('1');
    setOriginalInvoiceId('');
    setCondition('GOOD');
    setLines([emptyLine(firstWh)]);
    setError(null);
    setRepDetail(null);
  }, [open]); // eslint-disable-line

  useEffect(() => {
    if (open && !financialAccountId && activeCashAccounts.length > 0) {
      setFinancialAccountId(activeCashAccounts.find((a) => a.kind === 'CASHBOX')?.id ?? activeCashAccounts[0].id);
    }
  }, [open, activeCashAccounts, financialAccountId]);

  useEffect(() => {
    if (open && !warehouseId && (warehouses.data ?? []).length > 0) {
      const id = warehouses.data![0].id;
      setWarehouseId(id);
      setLines((ls) => ls.map((l) => (l.warehouseId ? l : { ...l, warehouseId: id })));
    }
  }, [open, warehouses.data, warehouseId]);

  useEffect(() => {
    if (!representativeId) {
      setRepDetail(null);
      return;
    }
    let stale = false;
    get<{ vehicle?: { warehouseId: string } | null }>(`representatives/${representativeId}`)
      .then((r) => {
        if (stale) return;
        setRepDetail(r);
        if (r.vehicle?.warehouseId) {
          const whId = r.vehicle.warehouseId;
          setWarehouseId(whId);
          setLines((ls) => ls.map((l) => ({ ...l, warehouseId: whId })));
        }
      })
      .catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [representativeId]);

  // Customer balance and credit limit, shown under the customer.
  useEffect(() => {
    if (!open || !isSales || isReturn || !partyId) {
      setCustomerPos(null);
      return;
    }
    let stale = false;
    get<{ balance: string; creditLimit: string }>(`sales/customer-position/${partyId}`)
      .then((r) => {
        if (!stale) setCustomerPos(r);
      })
      .catch(() => {
        if (!stale) setCustomerPos(null);
      });
    return () => {
      stale = true;
    };
  }, [open, isSales, isReturn, partyId]);

  // Available stock per warehouse used by the lines, shown next to each product.
  const usedWarehouseKey = useMemo(
    () => [...new Set([warehouseId, ...lines.map((l) => l.warehouseId)].filter(Boolean))].sort().join(','),
    [warehouseId, lines],
  );
  useEffect(() => {
    if (!open || !isSales || isReturn || !usedWarehouseKey) return;
    let stale = false;
    for (const wid of usedWarehouseKey.split(',')) {
      get<{ productId: string; quantity: string }[]>(`sales/stock-availability?warehouseId=${wid}`)
        .then((rows) => {
          if (stale) return;
          setStock((prev) => ({ ...prev, [wid]: Object.fromEntries(rows.map((r) => [r.productId, Number(r.quantity)])) }));
        })
        .catch(() => undefined);
    }
    return () => {
      stale = true;
    };
  }, [open, isSales, isReturn, usedWarehouseKey]);

  const factorOf = (line: DraftLine): number => {
    if (!line.product) return 1;
    if (!line.unitId || line.unitId === line.product.baseUnitId) return 1;
    const u = line.product.units?.find((x) => x.unitId === line.unitId);
    return u ? Number(u.factor) : 1;
  };
  const defaultPrice = (line: DraftLine): number => {
    if (!line.product) return 0;
    const factor = factorOf(line);
    const base = isSales
      ? Number(priceList === 'WHOLESALE' ? line.product.wholesalePrice : line.product.retailPrice)
      : Number(line.product.purchasePrice);
    return base * factor;
  };
  const priceOf = (line: DraftLine): number => (line.priceTouched ? Number(line.price || 0) : defaultPrice(line));
  const lineTotal = (line: DraftLine) => Math.max(0, Number(line.qty || 0) * priceOf(line) - (isSales ? Number(line.discount || 0) : 0));

  const vatRate = companyProfile.data?.vatRate && companyProfile.data.vatRate > 0 ? companyProfile.data.vatRate : 0.14;
  const totals = useMemo(() => {
    const subtotal = lines.reduce((a, l) => a + Number(l.qty || 0) * priceOf(l), 0);
    const discount = isSales ? lines.reduce((a, l) => a + Number(l.discount || 0), 0) : 0;
    const net = Math.max(0, subtotal - discount);
    const vat = applyVat ? Number((net * vatRate).toFixed(2)) : 0;
    return { subtotal, discount, net, vat, total: net + vat };
  }, [lines, priceList, isSales, applyVat, vatRate]); // eslint-disable-line

  const upfrontApplies = isSales && !isReturn && paymentKind === 'CREDIT';
  const paidNum = upfrontApplies ? Math.max(0, Number(paidAmount || 0)) : 0;
  const remainingNum = upfrontApplies ? Math.max(0, totals.total - paidNum) : 0;
  const overLimit = Boolean(customerPos && upfrontApplies && Number(customerPos.balance) + remainingNum > Number(customerPos.creditLimit));
  const needsCashbox = (paymentKind === 'CASH' || paidNum > 0) && !representativeId;

  function handleHeaderWarehouseChange(newWhId: string) {
    const oldWhId = warehouseId;
    setWarehouseId(newWhId);
    setLines((ls) => ls.map((l) => (!l.warehouseId || l.warehouseId === oldWhId ? { ...l, warehouseId: newWhId } : l)));
  }

  function setLine(key: string, patch: Partial<DraftLine>) {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  function pickProduct(key: string, p: ProductLite | null) {
    setLines((ls) =>
      ls.map((l) =>
        l.key === key
          ? { ...l, product: p, unitId: p?.baseUnitId ?? '', price: '', priceTouched: false }
          : l,
      ),
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const valid = lines.filter((l) => l.product && Number(l.qty) > 0);
      if (valid.length === 0) throw new Error(tr('أضف صنفًا واحدًا على الأقل', 'Add at least one product'));
      if (!warehouseId) throw new Error(tr('اختر المخزن', 'Choose a warehouse'));
      if (upfrontApplies && paidNum > totals.total + 0.004) throw new Error(tr('المبلغ المدفوع أكبر من إجمالي الفاتورة', 'Paid amount exceeds the invoice total'));
      if (needsCashbox && !financialAccountId && activeCashAccounts.length > 0) {
        throw new Error(tr('اختر الخزنة للنقدي', 'Choose a cashbox for cash payment'));
      }
      if (!isSales && !partyId) throw new Error(tr('اختر المورد', 'Choose a supplier'));
      const payload: Record<string, unknown> = {
        idempotencyKey: uuid(),
        invoiceDate: date,
        paymentKind,
        warehouseId,
        applyVat,
        ...(needsCashbox && financialAccountId ? { financialAccountId } : {}),
        ...(upfrontApplies && paidNum > 0 ? { paidAmount: paidNum.toFixed(2) } : {}),
        note: note || undefined,
        ...(isSales && !isReturn && paymentKind === 'CREDIT' && creditOverrideReason.trim() ? { creditOverrideReason: creditOverrideReason.trim() } : {}),
        ...(isSales && negativeStockReason.trim() ? { negativeStockReason: negativeStockReason.trim() } : {}),
        lines: valid.map((l) => ({
          productId: l.product!.id,
          ...(l.warehouseId && l.warehouseId !== warehouseId ? { warehouseId: l.warehouseId } : {}),
          quantity: l.qty,
          ...(l.unitId && l.unitId !== l.product!.baseUnitId ? { unitId: l.unitId } : {}),
          ...(isSales
            ? {
                ...(l.priceTouched ? { unitPrice: l.price } : {}),
                ...(Number(l.discount) > 0 ? { discount: l.discount } : {}),
              }
            : {
                unitPrice: priceOf(l).toFixed(4),
                ...(l.batchNo.trim() ? { batchNo: l.batchNo.trim() } : {}),
                ...(l.expiryDate ? { expiryDate: l.expiryDate } : {}),
              }),
        })),
      };
      if (isSales) {
        if (partyId) payload.customerId = partyId;
        if (representativeId) payload.representativeId = representativeId;
        payload.priceList = priceList;
        if (isReturn) {
          if (originalInvoiceId) payload.originalInvoiceId = originalInvoiceId;
          payload.condition = condition;
        }
      } else {
        payload.supplierId = partyId;
        if (supplierRef) payload.supplierRef = supplierRef;
        if (!isReturn && shippingCost) payload.shippingCost = shippingCost;
        if (!isReturn && currency && currency !== 'EGP') payload.currency = currency;
        if (!isReturn && currency && currency !== 'EGP') payload.exchangeRate = exchangeRate;
      }
      const endpoint = isReturn ? `${side}/returns` : `${side}/invoices`;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const { enqueue } = await import('@/lib/offlineQueue');
        await enqueue({ method: 'POST', url: `/api/proxy/${endpoint}`, body: payload });
        toast.success(tr('تم حفظ المستند محليًا — سيتم المزامنة عند عودة الاتصال', 'Document saved offline — will sync when online'));
        onSaved();
        return;
      }
      const saved = await post<Invoice>(endpoint, payload);
      toast.success(`${tr('تم حفظ المستند', 'Document saved')} #${saved.number} · ${saved.total}`);
      onSaved();
    } catch (err) {
      const message = (err as Error).message ?? '';
      setError(
        /negativeStockReason/i.test(message)
          ? tr(
              'الرصيد غير كافٍ لأحد الأصناف في هذا المخزن. اختر مخزنًا فيه رصيد، أو اكتب «سبب البيع بكمية أكبر من المخزون» (يتطلب صلاحية الاستثناء).',
              'Not enough stock for an item in this warehouse. Pick a warehouse with stock, or enter the reason for selling more than the balance (requires the override permission).',
            )
          : message,
      );
    } finally {
      setBusy(false);
    }
  }

  const warehouseOptions = warehouses.data ?? [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        isReturn
          ? tr('مرتجع جديد', 'New return')
          : isSales
            ? tr('فاتورة بيع جديدة', 'New sales invoice')
            : tr('فاتورة شراء جديدة', 'New purchase invoice')
      }
      size="xl"
      footer={
        <>
          <div style={{ marginInlineEnd: 'auto', fontWeight: 700 }}>
            {tr('الإجمالي', 'Total')}: <Money value={totals.total.toFixed(2)} bold />
          </div>
          <Button variant="ghost" type="button" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" form="invoice-form" loading={busy} icon="save">{tr('حفظ وترحيل', 'Save & post')}</Button>
        </>
      }
    >
      <form id="invoice-form" onSubmit={submit}>
        <div className="form-grid">
          <Field label={tr('التاريخ', 'Date')} required className="col-3">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required dir="ltr" />
          </Field>
          <Field label={isSales ? tr('العميل', 'Customer') : tr('المورد', 'Supplier')} required={!isSales || paymentKind === 'CREDIT'} className="col-5">
            <Select value={partyId} onChange={(e) => setPartyId(e.target.value)} required={!isSales || paymentKind === 'CREDIT'}>
              <option value="">{isSales ? tr('بيع نقدي بدون عميل', 'Cash sale without customer') : '—'}</option>
              {(parties.data?.items ?? []).map((p) => (
                <option key={p.id} value={p.id}>{p.code} · {p.nameAr}</option>
              ))}
            </Select>
            {customerPos ? (
              <div className="hint" style={{ marginTop: 4, color: overLimit ? 'var(--danger)' : undefined }}>
                {tr('المديونية الحالية', 'Current balance')}: <Money value={customerPos.balance} /> · {tr('الحد الائتماني', 'Credit limit')}: <Money value={customerPos.creditLimit} />
                {overLimit ? ` · ${tr('الفاتورة تتجاوز الحد', 'This invoice exceeds the limit')}` : ''}
              </div>
            ) : null}
          </Field>
          <Field label={tr('المخزن الافتراضي', 'Default warehouse')} required className="col-4">
            <Select value={warehouseId} onChange={(e) => handleHeaderWarehouseChange(e.target.value)} required>
              <option value="">—</option>
              {warehouseOptions.map((w) => (
                <option key={w.id} value={w.id}>{w.code} · {lang === 'ar' ? w.nameAr : w.nameEn}</option>
              ))}
            </Select>
          </Field>

          <Field label={tr('طريقة السداد', 'Payment')} className="col-3">
            <Select value={paymentKind} onChange={(e) => setPaymentKind(e.target.value as 'CASH' | 'CREDIT')}>
              <option value="CASH">{tr('نقدي', 'Cash')}</option>
              <option value="CREDIT" disabled={!isSales || !can(me, 'sales:credit_sale')}>{tr('آجل', 'Credit')}</option>
            </Select>
          </Field>

          {upfrontApplies ? (
            <>
              <Field label={tr('المبلغ المدفوع الآن', 'Paid now')} className="col-3">
                <Input type="number" min="0" step="0.01" dir="ltr" value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} placeholder="0.00" />
              </Field>
              <Field label={tr('المتبقي آجل', 'Remaining on credit')} className="col-3">
                <Input dir="ltr" readOnly value={remainingNum.toFixed(2)} />
              </Field>
            </>
          ) : null}

          {needsCashbox ? (
            <Field label={tr('الخزنة / الحساب المالي', 'Cashbox / Account')} required className="col-3">
              <Select value={financialAccountId} onChange={(e) => setFinancialAccountId(e.target.value)} required>
                <option value="">—</option>
                {activeCashAccounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.code} · {lang === 'ar' ? a.nameAr : a.nameEn}</option>
                ))}
              </Select>
            </Field>
          ) : null}

          <Field label={tr('الضريبة (VAT)', 'VAT')} className="col-3">
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, height: 38, padding: '0 10px', border: '1px solid var(--line)', borderRadius: 8, cursor: 'pointer', background: 'var(--card)' }}>
              <input type="checkbox" checked={applyVat} onChange={(e) => setApplyVat(e.target.checked)} />
              <span>{tr(`تطبيق ضريبة ${(vatRate * 100).toFixed(0)}%`, `Apply ${(vatRate * 100).toFixed(0)}% VAT`)}</span>
            </label>
          </Field>

          {isSales ? (
            <>
              <Field label={tr('قائمة الأسعار', 'Price list')} className="col-3">
                <Select value={priceList} onChange={(e) => setPriceList(e.target.value as 'RETAIL' | 'WHOLESALE')}>
                  <option value="RETAIL">{tr('قطاعي', 'Retail')}</option>
                  <option value="WHOLESALE">{tr('جملة', 'Wholesale')}</option>
                </Select>
              </Field>
              <Field label={tr('المندوب', 'Representative')} className="col-3">
                <Select value={representativeId} onChange={(e) => setRepresentativeId(e.target.value)}>
                  <option value="">—</option>
                  {(reps.data?.items ?? []).map((r) => <option key={r.id} value={r.id}>{r.code ? `${r.code} · ` : ''}{r.nameAr}</option>)}
                </Select>
              </Field>
              <Field label={tr('مرجع المستند', 'Reference')} className="col-3">
                <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={tr('ملاحظات…', 'Notes…')} />
              </Field>
              {!isReturn && paymentKind === 'CREDIT' ? (
                <Field label={tr('سبب تجاوز حد الائتمان (إن لزم)', 'Credit-limit override reason (if needed)')} className="col-6">
                  <Input value={creditOverrideReason} onChange={(e) => setCreditOverrideReason(e.target.value)} placeholder={tr('يُطلب فقط عند تجاوز الحد وبصلاحية الاستثناء', 'Only needed when the limit is exceeded, with the override permission')} />
                </Field>
              ) : null}
              {can(me, 'inventory:override_negative') ? (
                <Field label={tr('سبب البيع بكمية أكبر من المخزون (إن لزم)', 'Negative-stock reason (if needed)')} className="col-6">
                  <Input value={negativeStockReason} onChange={(e) => setNegativeStockReason(e.target.value)} placeholder={tr('يُطلب فقط عند تجاوز الرصيد وبصلاحية الاستثناء', 'Only needed when stock is insufficient, with the override permission')} />
                </Field>
              ) : null}
            </>
          ) : (
            <>
              <Field label={tr('مرجع المورد', 'Supplier reference')} className="col-3">
                <Input value={supplierRef} onChange={(e) => setSupplierRef(e.target.value)} />
              </Field>
              <Field label={tr('مصاريف الشحن', 'Shipping cost')} className="col-3">
                <Input type="number" min="0" step="0.01" dir="ltr" value={shippingCost} disabled={isReturn} onChange={(e) => setShippingCost(e.target.value)} />
              </Field>
              <Field label={tr('العملة', 'Currency')} className="col-3">
                <Input value={currency} disabled={isReturn} onChange={(e) => setCurrency(e.target.value.toUpperCase())} dir="ltr" />
              </Field>
              {currency && currency !== 'EGP' ? (
                <Field label={tr('سعر الصرف', 'Exchange rate')} className="col-3">
                  <Input type="number" min="0" step="0.000001" dir="ltr" value={exchangeRate} disabled={isReturn} onChange={(e) => setExchangeRate(e.target.value)} />
                </Field>
              ) : null}
              <Field label={tr('ملاحظات', 'Notes')} className="col-3">
                <Input value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
            </>
          )}

          {isReturn ? (
            <>
              <Field label={tr('الفاتورة الأصلية', 'Original invoice')} className="col-4">
                <Input value={originalInvoiceId} onChange={(e) => setOriginalInvoiceId(e.target.value)} placeholder={tr('رقم الفاتورة (اختياري)', 'Invoice id (optional)')} dir="ltr" />
              </Field>
              <Field label={tr('حالة البضاعة', 'Condition')} className="col-4">
                <Select value={condition} onChange={(e) => setCondition(e.target.value as 'GOOD' | 'DAMAGED')}>
                  <option value="GOOD">{tr('سليمة', 'Good')}</option>
                  <option value="DAMAGED">{tr('تالفة', 'Damaged')}</option>
                </Select>
              </Field>
            </>
          ) : null}
        </div>

        {representativeId && !repDetail?.vehicle ? (
          <div className="mt-8"><ErrorNote error={tr('هذا المندوب ليس له سيارة/مخزن عهدة', 'This representative has no vehicle warehouse')} /></div>
        ) : null}

        <div className="section-title mt-16">{tr('بنود المستند', 'Document lines')}</div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th style={{ minWidth: 230 }}>{tr('الصنف', 'Product')}</th>
                <th style={{ minWidth: 145 }}>{tr('المخزن', 'Warehouse')}</th>
                <th style={{ width: 115 }}>{tr('الوحدة', 'Unit')}</th>
                <th style={{ width: 100 }}>{tr('الكمية', 'Qty')}</th>
                <th style={{ width: 120 }}>{tr('السعر', 'Price')}</th>
                {isSales ? <th style={{ width: 110 }}>{tr('خصم', 'Discount')}</th> : null}
                {!isSales ? <th style={{ width: 120 }}>{tr('الباتش', 'Batch')}</th> : null}
                {!isSales ? <th style={{ width: 150 }}>{tr('الصلاحية', 'Expiry')}</th> : null}
                <th style={{ width: 120 }}>{tr('الإجمالي', 'Total')}</th>
                <th style={{ width: 40 }} />
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.key}>
                  <td>
                    <ProductPicker
                      value={line.product}
                      onPick={(p) => pickProduct(line.key, p)}
                    />
                    {isSales && !isReturn && line.product ? (() => {
                      const byWh = stock[line.warehouseId || warehouseId];
                      if (!byWh) return null;
                      const available = byWh[line.product.id] ?? 0;
                      const short = Number(line.qty || 0) * factorOf(line) > available;
                      return (
                        <div className="hint" style={{ marginTop: 4, color: short ? 'var(--danger)' : undefined }}>
                          {tr('المتاح في المخزن', 'In stock')}: <Qty value={String(available)} />{short ? ` · ${tr('الكمية أكبر من المتاح', 'Quantity exceeds stock')}` : ''}
                        </div>
                      );
                    })() : null}
                  </td>
                  <td>
                    <Select
                      value={line.warehouseId || warehouseId}
                      disabled={Boolean(representativeId)}
                      onChange={(e) => setLine(line.key, { warehouseId: e.target.value })}
                    >
                      {warehouseOptions.map((w) => (
                        <option key={w.id} value={w.id}>{w.code} · {lang === 'ar' ? w.nameAr : w.nameEn}</option>
                      ))}
                    </Select>
                  </td>
                  <td>
                    <Select
                      value={line.unitId}
                      disabled={!line.product}
                      onChange={(e) => setLine(line.key, { unitId: e.target.value, priceTouched: false })}
                    >
                      {line.product ? (
                        <>
                          <option value={line.product.baseUnitId}>
                            {line.product.baseUnit ? (lang === 'ar' ? line.product.baseUnit.nameAr : line.product.baseUnit.nameEn) : tr('أساسية', 'Base')}
                          </option>
                          {(line.product.units ?? []).map((u) => (
                            <option key={u.unitId} value={u.unitId}>
                              {u.unit ? (lang === 'ar' ? u.unit.nameAr : u.unit.nameEn) : u.unitId} ×{u.factor}
                            </option>
                          ))}
                        </>
                      ) : <option value="">—</option>}
                    </Select>
                  </td>
                  <td>
                    <Input
                      type="number"
                      min="0.0001"
                      step="0.0001"
                      dir="ltr"
                      value={line.qty}
                      onChange={(e) => setLine(line.key, { qty: e.target.value })}
                    />
                  </td>
                  <td>
                    <Input
                      type="number"
                      min="0"
                      step="0.0001"
                      dir="ltr"
                      value={line.priceTouched ? line.price : line.product ? defaultPrice(line).toFixed(2) : ''}
                      disabled={!line.product || (isSales && !can(me, 'sales:edit_price'))}
                      onChange={(e) => setLine(line.key, { price: e.target.value, priceTouched: true })}
                    />
                  </td>
                  {isSales ? (
                    <td>
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        dir="ltr"
                        value={line.discount}
                        disabled={!can(me, 'sales:discount')}
                        onChange={(e) => setLine(line.key, { discount: e.target.value })}
                      />
                    </td>
                  ) : null}
                  {!isSales ? (
                    <td>
                      <Input value={line.batchNo} onChange={(e) => setLine(line.key, { batchNo: e.target.value })} placeholder={tr('اختياري', 'Optional')} />
                    </td>
                  ) : null}
                  {!isSales ? (
                    <td>
                      <Input type="date" value={line.expiryDate} onChange={(e) => setLine(line.key, { expiryDate: e.target.value })} />
                    </td>
                  ) : null}
                  <td><Money value={lineTotal(line).toFixed(2)} bold /></td>
                  <td>
                    <IconButton
                      icon="trash"
                      danger
                      title={tr('حذف البند', 'Remove line')}
                      disabled={lines.length === 1}
                      onClick={() => setLines((ls) => ls.filter((l) => l.key !== line.key))}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Button variant="ghost" size="sm" icon="plus" type="button" className="mt-8" onClick={() => setLines((ls) => [...ls, emptyLine(warehouseId)])}>
          {tr('إضافة بند', 'Add line')}
        </Button>

        <SummaryStrip
          items={[
            { label: tr('الإجمالي قبل الخصم', 'Subtotal'), value: <Money value={totals.subtotal.toFixed(2)} /> },
            ...(isSales ? [{ label: tr('الخصومات', 'Discounts'), value: <Money value={totals.discount.toFixed(2)} /> }] : []),
            { label: tr('الصافي قبل الضريبة', 'Net'), value: <Money value={totals.net.toFixed(2)} /> },
            { label: tr('الضريبة', 'VAT'), value: <Money value={totals.vat.toFixed(2)} /> },
            ...(!isSales && shippingCost ? [{ label: tr('الشحن', 'Shipping'), value: <Money value={shippingCost} /> }] : []),
            { label: tr('الإجمالي النهائي', 'Grand Total'), value: <Money value={totals.total.toFixed(2)} bold /> },
            ...(upfrontApplies ? [{ label: tr('المدفوع الآن', 'Paid now'), value: <Money value={paidNum.toFixed(2)} /> }, { label: tr('على العميل', 'On customer account'), value: <Money value={remainingNum.toFixed(2)} bold /> }] : []),
          ]}
        />

        {error ? <div className="mt-16"><ErrorNote error={error} /></div> : null}
      </form>
    </Modal>
  );
}

/* --------------------------------------------------------------- detail */

function InvoiceDetailModal({ side, id, onClose, onChanged }: { side: Side; id: string; onClose: () => void; onChanged: () => void }) {
  const { tr, lang } = useApp();
  const toast = useToast();
  const me = useMe();
  const { data, error, loading } = useApi<Invoice>(`${side}/invoices/${id}`);
  const company = useApi<CompanyProfile>('company-profile');
  const etaConfig = useApi<{ configured: boolean }>('eta/config');
  const waConfig = useApi<{ configured: boolean }>('whatsapp/config');
  const [cancelling, setCancelling] = useState(false);
  const [submittingEta, setSubmittingEta] = useState(false);
  const isSales = side === 'sales';
  const party = data ? (isSales ? data.customer : data.supplier) : null;

  function doPrint(mode: 'a4' | 'receipt') {
    if (!data) return;
    printInvoiceDocument(
      {
        number: data.number,
        kind: data.kind,
        side,
        invoiceDate: data.invoiceDate,
        createdAt: data.createdAt,
        paymentKind: data.paymentKind,
        status: data.status,
        subtotal: data.subtotal,
        discountTotal: data.discountTotal,
        vatTotal: data.vatTotal,
        total: data.total,
        shippingCost: data.shippingCost,
        note: data.note,
        partyName: party ? `${party.code} · ${party.nameAr}` : undefined,
        cashboxName: data.financialAccount ? (lang === 'ar' ? data.financialAccount.nameAr : data.financialAccount.nameEn ?? data.financialAccount.nameAr) : undefined,
        lines: (data.lines ?? []).map((l) => ({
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
      mode,
      lang,
    );
  }

  async function submitEta() {
    if (!data) return;
    setSubmittingEta(true);
    try {
      await post(`eta/invoices/${data.id}/submit`, {});
      toast.success(tr('تم إرسال الفاتورة إلى مصلحة الضرائب', 'Invoice submitted to the Tax Authority'));
      onChanged();
    } catch (err) {
      toast.failure((err as Error).message);
    } finally {
      setSubmittingEta(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={data ? `${tr('مستند', 'Document')} #${data.number}` : tr('مستند', 'Document')} size="xl"
      footer={
        <>
          <Button variant="ghost" icon="print" onClick={() => doPrint('a4')} disabled={!data}>{tr('طباعة فاتورة A4', 'Print A4')}</Button>
          <Button variant="ghost" icon="print" onClick={() => doPrint('receipt')} disabled={!data}>{tr('طباعة ريسيت', 'Print Receipt')}</Button>
          {isSales && data && data.status === 'POSTED' && !data.etaUuid && etaConfig.data?.configured ? (
            <Button variant="primary" icon="send" loading={submittingEta} onClick={submitEta}>{tr('إرسال إلى مصلحة الضرائب', 'Submit to Tax Authority')}</Button>
          ) : null}
          {isSales && data && data.status === 'POSTED' && waConfig.data?.configured && (data as any).customer?.phone ? (
            <Button variant="ghost" icon="send" onClick={async () => {
              try { await post(`whatsapp/send-invoice/${data.id}`, {}); toast.success(tr('تم الإرسال عبر WhatsApp', 'Sent via WhatsApp')); }
              catch (e) { toast.failure((e as Error).message); }
            }}>{tr('إرسال WhatsApp', 'Send WhatsApp')}</Button>
          ) : null}
          {data?.etaUuid ? (
            <Button variant="ghost" icon="refresh" onClick={async () => { try { await post(`eta/invoices/${data.id}/refresh`, {}); toast.success(tr('تم تحديث الحالة', 'Status refreshed')); onChanged(); } catch (e) { toast.failure((e as Error).message); } }}>{tr('تحديث حالة ETA', 'Refresh ETA status')}</Button>
          ) : null}
          {data && data.status === 'POSTED' && can(me, `${side}:cancel`) ? (
            <Button variant="danger" icon="x" onClick={() => setCancelling(true)}>{tr('إلغاء المستند', 'Cancel document')}</Button>
          ) : null}
        </>
      }
    >
      <ErrorNote error={error} />
      {loading && !data ? <Loading /> : null}
      {data ? (
        <div>
          <DetailGrid
            items={[
              { label: tr('النوع', 'Type'), value: data.kind === 'RETURN' ? tr('مرتجع', 'Return') : isSales ? tr('فاتورة بيع', 'Sales invoice') : tr('فاتورة شراء', 'Purchase invoice') },
              { label: tr('التاريخ', 'Date'), value: <DateText value={data.createdAt ?? data.invoiceDate} time={Boolean(data.createdAt)} /> },
              { label: isSales ? tr('العميل', 'Customer') : tr('المورد', 'Supplier'), value: party ? `${party.code} · ${party.nameAr}` : '—' },
              { label: tr('السداد', 'Payment'), value: data.paymentKind === 'CASH' ? tr('نقدي', 'Cash') : tr('آجل', 'Credit') },
              ...(isSales && data.kind === 'SALE' ? [{ label: tr('حالة التحصيل', 'Collection'), value: (() => { const c = collectionOf(data); return c === 'PAID' ? <Badge tone="ok">{tr('مدفوعة بالكامل', 'Paid')}</Badge> : c === 'PARTIAL' ? <Badge tone="warn">{tr('مدفوعة جزئياً', 'Partly paid')}</Badge> : <Badge tone="danger">{tr('غير مدفوعة', 'Unpaid')}</Badge>; })() }] : []),
              ...(isSales && data.kind === 'SALE' && data.paymentKind === 'CREDIT' ? [{ label: tr('المدفوع وقت الفاتورة', 'Paid at posting'), value: <Money value={data.paidAmount ?? '0'} /> }, { label: tr('المتبقي آجل', 'Left on credit'), value: <Money value={(Number(data.total) - Number(data.paidAmount ?? 0)).toFixed(2)} /> }] : []),
              ...(data.financialAccount ? [{ label: tr('الخزنة', 'Cashbox'), value: `${data.financialAccount.code} · ${lang === 'ar' ? data.financialAccount.nameAr : data.financialAccount.nameEn ?? data.financialAccount.nameAr}` }] : []),
              { label: tr('الحالة', 'Status'), value: data.status === 'POSTED' ? <Badge tone="ok">{tr('مرحّل', 'Posted')}</Badge> : <Badge tone="danger">{tr('ملغي', 'Cancelled')}</Badge> },
               ...(data.etaUuid ? [{ label: tr('ETA', 'Tax Authority'), value: <Badge tone="info">{data.etaStatus ?? 'SUBMITTED'}</Badge> }] : []),
              { label: tr('ملاحظات', 'Notes'), value: data.note || '—' },
              ...(data.cancelReason ? [{ label: tr('سبب الإلغاء', 'Cancel reason'), value: data.cancelReason }] : []),
            ]}
          />
          <div className="table-wrap mt-16">
            <table className="table">
              <thead>
                <tr>
                  <th>{tr('الصنف', 'Product')}</th>
                  <th>{tr('المخزن', 'Warehouse')}</th>
                  <th>{tr('الكمية', 'Qty')}</th>
                  <th>{tr('السعر', 'Price')}</th>
                  {isSales ? <th>{tr('الخصم', 'Discount')}</th> : null}
                  <th style={{ textAlign: 'end' }}>{tr('الصافي', 'Net')}</th>
                </tr>
              </thead>
              <tbody>
                {(data.lines ?? []).map((l) => (
                  <tr key={l.id}>
                    <td>
                      <span className="tree-code" style={{ marginInlineEnd: 6 }}>{l.product?.code ?? l.productId.slice(0, 8)}</span>
                      <span>{l.product ? (lang === 'ar' ? l.product.nameAr : l.product.nameEn ?? l.product.nameAr) : ''}</span>
                    </td>
                    <td>{l.warehouse ? (lang === 'ar' ? l.warehouse.nameAr : l.warehouse.nameEn ?? l.warehouse.nameAr) : '—'}</td>
                    <td><Qty value={l.enteredQty} /></td>
                    <td><Money value={l.unitPrice} /></td>
                    {isSales ? <td><Money value={l.discount} /></td> : null}
                    <td style={{ textAlign: 'end' }}><Money value={l.lineNet} bold /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <SummaryStrip
            items={[
              { label: tr('قبل الخصم', 'Subtotal'), value: <Money value={data.subtotal} /> },
              ...(isSales ? [{ label: tr('الخصم', 'Discount'), value: <Money value={data.discountTotal} /> }] : []),
              { label: tr('الضريبة', 'VAT'), value: <Money value={data.vatTotal} /> },
              ...(!isSales && data.shippingCost ? [{ label: tr('الشحن', 'Shipping'), value: <Money value={data.shippingCost} /> }] : []),
              { label: tr('الإجمالي', 'Total'), value: <Money value={data.total} bold /> },
            ]}
          />
        </div>
      ) : null}

      <CancelModal side={side} invoice={cancelling && data ? data : null} onClose={() => setCancelling(false)} onDone={() => { setCancelling(false); onChanged(); }} />
    </Modal>
  );
}

/* --------------------------------------------------------------- cancel */

function CancelModal({ side, invoice, onClose, onDone }: { side: Side; invoice: Invoice | null; onClose: () => void; onDone: () => void }) {
  const { tr } = useApp();
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setReason(''), [invoice]);
  if (!invoice) return null;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await post(`${side}/invoices/${invoice!.id}/cancel`, { reason });
      toast.success(tr('تم إلغاء المستند وعكس القيد', 'Document cancelled and entry reversed'));
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={`${tr('إلغاء المستند', 'Cancel document')} #${invoice.number}`} subtitle={tr('سيتم عكس القيد المحاسبي وإرجاع المخزون', 'The journal entry will be reversed and stock returned')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>{tr('تراجع', 'Back')}</Button>
          <Button variant="danger" loading={busy} disabled={reason.trim().length < 3} onClick={submit}>{tr('تأكيد الإلغاء', 'Confirm cancel')}</Button>
        </>
      }
    >
      <Field label={tr('سبب الإلغاء', 'Reason')} required>
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder={tr('اكتب سبب الإلغاء (3 أحرف على الأقل)…', 'Reason (at least 3 characters)…')} />
      </Field>
      <ErrorNote error={error} />
    </Modal>
  );
}
