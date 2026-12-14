'use client';

import React, { useState } from 'react';
import { useApp, useConfirm, useToast } from '@/components/Providers';
import { Badge, Button, Card, CardHead, DataTable, DateText, EmptyState, ErrorNote, Field, Input, Loading, Money, PageHeader, Select } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { post } from '@/lib/api';

interface Conn { id: string; platform: string; storeName: string; storeUrl?: string | null; warehouseId?: string | null; isActive: boolean }
interface Order { id: string; platform: string; remoteOrderId: string; remoteNumber?: string | null; status: string; customerName?: string | null; total: string; currency: string; createdAt: string; connection: { platform: string; storeName: string } }

export default function EcommercePage() {
  const { tr } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const connections = useApi<Conn[]>('ecommerce/connections');
  const orders = useApi<Order[]>('ecommerce/orders');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ platform: 'SALLA', storeName: '', storeUrl: '', warehouseId: '' });
  const warehouses = useApi<{ id: string; code: string; nameAr: string }[]>('warehouses?pageSize=100');

  async function createConn() {
    try {
      await post('ecommerce/connections', form);
      toast.success(tr('تم حفظ الاتصال', 'Connection saved'));
      setCreating(false);
      connections.reload?.();
    } catch (e) { toast.failure((e as Error).message); }
  }

  async function delConn(id: string) {
    if (!(await confirm({ title: tr('حذف الاتصال', 'Delete connection'), message: tr('سيتم إيقاف استيراد الطلبات من هذا الاتصال.', 'Order imports from this connection will stop.'), danger: true }))) return;
    try {
      // The API intentionally exposes a soft-delete POST route, not DELETE.
      await post(`ecommerce/connections/${id}/delete`);
      toast.success(tr('تم الحذف', 'Deleted'));
      connections.reload?.();
    } catch (e) { toast.failure((e as Error).message); }
  }

  const origin = typeof window !== 'undefined' ? window.location.origin.replace('3000', '8000') : '';

  return (
    <>
      <PageHeader title={tr('التجارة الإلكترونية', 'E-commerce')} sub={tr('ربط Salla / Zid / Shopify واستيراد الطلبات', 'Connect Salla / Zid / Shopify and import orders')} />
      <div style={{ marginBottom: 12, display: 'flex', justifyContent: 'flex-end' }}>
        <Button icon="plus" onClick={() => setCreating(true)}>{tr('اتصال جديد', 'New connection')}</Button>
      </div>

      <Card style={{ marginBottom: 16 }}>
        <CardHead title={tr('الاتصالات', 'Connections')} />
        <ErrorNote error={connections.error} />
        {connections.loading && !connections.data ? <Loading /> : null}
        {connections.data ? (
          <DataTable<Conn>
            rows={connections.data}
            rowKey={(r) => r.id}
            columns={[
              { key: 'platform', header: tr('المنصة', 'Platform'), render: (r) => <Badge tone="info">{r.platform}</Badge> },
              { key: 'store', header: tr('المتجر', 'Store'), render: (r) => r.storeName },
              { key: 'url', header: tr('الرابط', 'URL'), render: (r) => r.storeUrl || '—' },
              { key: 'status', header: tr('الحالة', 'Status'), render: (r) => r.isActive ? <Badge tone="ok">{tr('نشط', 'Active')}</Badge> : <Badge tone="muted">{tr('موقوف', 'Inactive')}</Badge> },
              { key: 'del', header: '', align: 'end', render: (r) => <Button size="sm" variant="danger-ghost" icon="trash" onClick={() => delConn(r.id)}>{tr('حذف', 'Delete')}</Button> },
            ]}
            empty={<EmptyState title={tr('لا توجد اتصالات', 'No connections')} />}
          />
        ) : null}
        <div className="muted" style={{ padding: 12, fontSize: 12 }}>
          {tr('Webhook URL:', 'Webhook URL:')} <code dir="ltr">{origin}/api/ecommerce/webhooks/{'{platform}'}?connectionId={'{id}'}</code>
        </div>
      </Card>

      <Card>
        <CardHead title={tr('الطلبات المستوردة', 'Imported orders')} />
        <ErrorNote error={orders.error} />
        {orders.loading && !orders.data ? <Loading /> : null}
        {orders.data ? (
          <DataTable<Order>
            rows={orders.data}
            rowKey={(r) => r.id}
            columns={[
              { key: 'platform', header: tr('المنصة', 'Platform'), render: (r) => <Badge tone="info">{r.platform}</Badge> },
              { key: 'num', header: tr('رقم الطلب', 'Order #'), render: (r) => r.remoteNumber || r.remoteOrderId },
              { key: 'customer', header: tr('العميل', 'Customer'), render: (r) => r.customerName || '—' },
              { key: 'total', header: tr('الإجمالي', 'Total'), align: 'end', render: (r) => <Money value={r.total} /> },
              { key: 'status', header: tr('الحالة', 'Status'), render: (r) => r.status === 'IMPORTED' ? <Badge tone="ok">{tr('مستورد', 'Imported')}</Badge> : r.status === 'FAILED' ? <Badge tone="danger">{tr('فشل', 'Failed')}</Badge> : <Badge tone="warn">{r.status}</Badge> },
              { key: 'date', header: tr('التاريخ', 'Date'), render: (r) => <DateText value={r.createdAt} /> },
            ]}
            empty={<EmptyState title={tr('لا توجد طلبات', 'No orders')} />}
          />
        ) : null}
      </Card>

      {creating ? (
        <div className="modal-backdrop" onClick={() => setCreating(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 520 }}>
            <div className="modal-head"><h3>{tr('اتصال جديد', 'New connection')}</h3></div>
            <div className="modal-body">
              <Field label={tr('المنصة', 'Platform')}>
                <Select value={form.platform} onChange={(e) => setForm({ ...form, platform: e.target.value })}>
                  <option value="SALLA">Salla</option>
                  <option value="ZID">Zid</option>
                  <option value="SHOPIFY">Shopify</option>
                </Select>
              </Field>
              <Field label={tr('اسم المتجر', 'Store name')}><Input value={form.storeName} onChange={(e) => setForm({ ...form, storeName: e.target.value })} /></Field>
              <Field label={tr('رابط المتجر', 'Store URL')}><Input value={form.storeUrl} onChange={(e) => setForm({ ...form, storeUrl: e.target.value })} dir="ltr" /></Field>
              <Field label={tr('المخزن', 'Warehouse')}>
                <Select value={form.warehouseId} onChange={(e) => setForm({ ...form, warehouseId: e.target.value })}>
                  <option value="">{tr('اختر…', 'Choose…')}</option>
                  {(warehouses.data ?? []).map((w) => <option key={w.id} value={w.id}>{w.code} · {w.nameAr}{(w as { nameEn?: string }).nameEn ? ` / ${(w as { nameEn?: string }).nameEn}` : ''}</option>)}
                </Select>
              </Field>
            </div>
            <div className="modal-foot">
              <Button variant="ghost" onClick={() => setCreating(false)}>{tr('إلغاء', 'Cancel')}</Button>
              <Button onClick={createConn}>{tr('حفظ', 'Save')}</Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}