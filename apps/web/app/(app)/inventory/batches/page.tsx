'use client';

import React, { useMemo, useState } from 'react';
import { useApp, useToast } from '@/components/Providers';
import { Badge, Button, Card, CardHead, DataTable, DateText, EmptyState, ErrorNote, Field, Input, Loading, Money, Modal, PageHeader, Pagination, Qty, Select } from '@/components/ui';
import { useApi, usePaged } from '@/lib/hooks';
import { post } from '@/lib/api';
import { queryString, today } from '@/lib/format';

interface Layer {
  id: string;
  batchNo: string | null;
  expiryDate: string | null;
  remaining: string;
  quantity: string;
  unitCost: string;
  receivedAt: string;
  product: { code: string; nameAr: string; nameEn: string };
  warehouse: { code: string; nameAr: string; nameEn: string };
}
interface Warehouse { id: string; code: string; nameAr: string; nameEn: string; isActive: boolean }
interface LowRow { productId: string; code: string; nameAr: string; nameEn: string; onHand: string; reorderLevel: string; minLevel: string; shortfall: string; belowMin: boolean }
interface Product { id: string; code: string; purchasePrice: string; baseUnitId: string }
interface Supplier { id: string; code: string; nameAr: string; nameEn: string }

export default function BatchesPage() {
  const { tr, lang } = useApp();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [warehouseId, setWarehouseId] = useState('');
  const [expiringWithinDays, setExpiringWithinDays] = useState('');
  const warehouses = useApi<Warehouse[]>('warehouses');

  const path = useMemo(
    () => `inventory/batches${queryString({ page, pageSize: 50, warehouseId, expiringWithinDays })}`,
    [page, warehouseId, expiringWithinDays],
  );
  const layers = usePaged<Layer>(path);
  const name = (a: { nameAr: string; nameEn: string }) => (lang === 'ar' ? a.nameAr : a.nameEn);

  // Expiring soon (30 days) for the banner
  const expiringSoon = usePaged<Layer>(`inventory/batches${queryString({ pageSize: 100, expiringWithinDays: '30', ...(warehouseId ? { warehouseId } : {}) })}`);
  // Low stock for reorder suggestions
  const lowStock = useApi<LowRow[]>(`reports/inventory/low-stock${warehouseId ? `?warehouseId=${warehouseId}` : ''}`);
  const products = usePaged<Product>('products?pageSize=100');
  const suppliers = usePaged<Supplier>('suppliers?pageSize=100');

  const [poOpen, setPoOpen] = useState(false);
  const [poSupplier, setPoSupplier] = useState('');
  const [poWarehouse, setPoWarehouse] = useState('');
  const [poLines, setPoLines] = useState<Array<{ productId: string; code: string; name: string; qty: string; price: string }>>([]);
  const [poBusy, setPoBusy] = useState(false);
  const [poError, setPoError] = useState('');

  function openPo() {
    const rows = (lowStock.data ?? []).map((r) => {
      const p = (products.data?.items ?? []).find((x) => x.id === r.productId);
      return { productId: r.productId, code: r.code, name: lang === 'ar' ? r.nameAr : r.nameEn || r.nameAr, qty: r.shortfall || r.reorderLevel || '1', price: p?.purchasePrice ?? '0' };
    });
    setPoLines(rows);
    setPoWarehouse(warehouseId || (warehouses.data ?? []).find((w) => w.isActive)?.id || '');
    setPoOpen(true);
  }

  async function submitPo() {
    if (!poSupplier || !poWarehouse || poLines.length === 0) {
      setPoError(tr('اختر موردًا ومخزنًا وتأكد من وجود أصناف في الاقتراح.', 'Select a supplier and warehouse and ensure there are suggestion lines.'));
      return;
    }
    setPoError('');
    setPoBusy(true);
    try {
      await post('purchases/orders', {
        orderDate: today(),
        supplierId: poSupplier,
        warehouseId: poWarehouse,
        lines: poLines.filter((l) => Number(l.qty) > 0).map((l) => ({ productId: l.productId, quantity: l.qty, unitPrice: l.price })),
      });
      toast.success(tr('تم إنشاء أمر الشراء', 'Purchase order created'));
      setPoOpen(false);
    } catch (e) { setPoError((e as Error).message); toast.failure((e as Error).message); }
    finally { setPoBusy(false); }
  }

  const expiringCount = expiringSoon.data?.total ?? 0;

  return (
    <>
      <PageHeader title={tr('الدفعات وتواريخ الانتهاء', 'Batches & expiry')} sub={tr('طبقات التكلفة مرتبة حسب تاريخ الانتهاء (FEFO)', 'Remaining cost layers ordered by expiry date (FEFO)')} />

      {expiringCount > 0 ? (
        <Card style={{ marginBottom: 12, borderInlineStart: '4px solid #f59e0b' }}>
          <div style={{ padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span><Badge tone="warn">{expiringCount}</Badge> {tr('دفعات تنتهي خلال 30 يومًا', 'batches expiring within 30 days')}</span>
            <Button size="sm" variant="ghost" onClick={() => setExpiringWithinDays('30')}>{tr('عرض', 'Show')}</Button>
          </div>
        </Card>
      ) : null}

      <Card style={{ marginBottom: 16 }}>
        <div className="form-grid" style={{ padding: '12px 16px 0' }}>
          <Field label={tr('المخزن', 'Warehouse')} className="col-3">
            <Select value={warehouseId} onChange={(e) => { setWarehouseId(e.target.value); setPage(1); }}>
              <option value="">{tr('جميع المخازن', 'All warehouses')}</option>
              {(warehouses.data ?? []).map((w) => <option key={w.id} value={w.id}>{w.code} · {name(w)}</option>)}
            </Select>
          </Field>
          <Field label={tr('تنتهي خلال (أيام)', 'Expiring within (days)')} className="col-3">
            <Input type="number" min={1} value={expiringWithinDays} onChange={(e) => { setExpiringWithinDays(e.target.value); setPage(1); }} />
          </Field>
        </div>
        <ErrorNote error={layers.error} />
        {layers.loading && !layers.data ? <div style={{ padding: 16 }}>{tr('جارٍ التحميل…', 'Loading…')}</div> : null}
        <DataTable<Layer>
          rows={layers.data?.items ?? []}
          rowKey={(r) => r.id}
          columns={[
            { key: 'product', header: tr('الصنف', 'Product'), render: (r) => `${r.product.code} · ${name(r.product)}` },
            { key: 'warehouse', header: tr('المخزن', 'Warehouse'), render: (r) => r.warehouse.code },
            { key: 'batch', header: tr('الدفعة', 'Batch'), render: (r) => r.batchNo ?? '—' },
            { key: 'expiry', header: tr('الانتهاء', 'Expiry'), render: (r) => (r.expiryDate ? <DateText value={r.expiryDate} /> : '—') },
            { key: 'remaining', header: tr('المتبقي', 'Remaining'), align: 'end', render: (r) => <Qty value={r.remaining} /> },
            { key: 'cost', header: tr('تكلفة الوحدة', 'Unit cost'), align: 'end', render: (r) => <Money value={r.unitCost} /> },
          ]}
          empty={<EmptyState title={tr('لا توجد دفعات', 'No batches')} sub={tr('لم يتم تسجيل دفعات أو تواريخ انتهاء بعد', 'No batches or expiry dates recorded yet')} />}
        />
        <Pagination
          page={layers.data?.page ?? page}
          pageSize={layers.data?.pageSize ?? 50}
          total={layers.data?.total ?? layers.data?.items.length ?? 0}
          onPage={setPage}
        />
      </Card>

      <Card>
        <CardHead
          title={tr('اقتراحات إعادة الطلب (Low stock)', 'Reorder suggestions (Low stock)')}
          sub={tr('أصناف تحت حد إعادة الطلب', 'Products below their reorder level')}
        />
        {lowStock.loading && !lowStock.data ? <Loading /> : lowStock.error ? <ErrorNote error={lowStock.error} /> : lowStock.data && lowStock.data.length > 0 ? (
          <>
            <DataTable<LowRow>
              rows={lowStock.data}
              rowKey={(r) => r.productId}
              columns={[
                { key: 'code', header: tr('الكود', 'Code'), width: '110px', render: (r) => <span className="tree-code">{r.code}</span> },
                { key: 'name', header: tr('الصنف', 'Product'), render: (r) => (lang === 'ar' ? r.nameAr : r.nameEn || r.nameAr) },
                { key: 'on', header: tr('المتاح', 'On hand'), align: 'end', render: (r) => <Qty value={r.onHand} /> },
                { key: 'lvl', header: tr('حد الطلب', 'Reorder level'), align: 'end', render: (r) => <Qty value={r.reorderLevel} /> },
                { key: 'short', header: tr('العجز', 'Shortfall'), align: 'end', render: (r) => <Badge tone="danger"><Qty value={r.shortfall} /></Badge> },
              ]}
              empty={<EmptyState title={tr('لا توجد أصناف تحت حد الطلب', 'No products below reorder level')} />}
            />
            <div style={{ padding: 12, display: 'flex', justifyContent: 'flex-end' }}>
              <Button icon="plus" onClick={openPo}>{tr('إنشاء أمر شراء من الاقتراحات', 'Create PO from suggestions')}</Button>
            </div>
          </>
        ) : (
          <EmptyState title={tr('لا توجد اقتراحات', 'No suggestions')} sub={tr('جميع الأصناف فوق حد الطلب', 'All products above reorder level')} />
        )}
      </Card>

      {poOpen ? (
        <div className="modal-backdrop" onClick={() => setPoOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 720 }}>
            <div className="modal-head"><h3>{tr('أمر شراء مقترح', 'Suggested purchase order')}</h3></div>
            <div className="modal-body" style={{ display: 'grid', gap: 12 }}>
              <ErrorNote error={poError} />
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <Field label={tr('المورد', 'Supplier')}>
                  <Select value={poSupplier} onChange={(e) => setPoSupplier(e.target.value)}>
                    <option value="">{tr('اختر…', 'Choose…')}</option>
                    {(suppliers.data?.items ?? []).map((s) => <option key={s.id} value={s.id}>{s.code} · {lang === 'ar' ? s.nameAr : s.nameEn}</option>)}
                  </Select>
                </Field>
                <Field label={tr('المخزن', 'Warehouse')}>
                  <Select value={poWarehouse} onChange={(e) => setPoWarehouse(e.target.value)}>
                    {(warehouses.data ?? []).filter((w) => w.isActive).map((w) => <option key={w.id} value={w.id}>{w.code} · {name(w)}</option>)}
                  </Select>
                </Field>
              </div>
              <DataTable<{ productId: string; code: string; name: string; qty: string; price: string }>
                rows={poLines}
                rowKey={(_, i) => String(i)}
                columns={[
                  { key: 'code', header: tr('الكود', 'Code'), width: '110px', render: (r) => <span className="tree-code">{r.code}</span> },
                  { key: 'name', header: tr('الصنف', 'Product'), render: (r) => r.name },
                  { key: 'qty', header: tr('الكمية', 'Qty'), align: 'end', render: (r, i) => <Input type="number" min="0.0001" step="0.0001" value={r.qty} style={{ width: 90 }} onChange={(e) => setPoLines((prev) => prev.map((l, idx) => idx === i ? { ...l, qty: e.target.value } : l))} /> },
                  { key: 'price', header: tr('السعر', 'Price'), align: 'end', render: (r, i) => <Input type="number" min="0" step="0.0001" value={r.price} style={{ width: 100 }} onChange={(e) => setPoLines((prev) => prev.map((l, idx) => idx === i ? { ...l, price: e.target.value } : l))} /> },
                ]}
                empty={<EmptyState title={tr('لا توجد أسطر', 'No lines')} />}
              />
            </div>
            <div className="modal-foot">
              <Button variant="ghost" onClick={() => setPoOpen(false)}>{tr('إلغاء', 'Cancel')}</Button>
              <Button loading={poBusy} onClick={submitPo} disabled={!poSupplier || !poWarehouse}>{tr('إنشاء أمر شراء', 'Create PO')}</Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}