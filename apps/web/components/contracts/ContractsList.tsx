'use client';

import React, { useEffect, useState } from 'react';
import { useApp } from '@/components/Providers';
import { Badge, Card, DataTable, DateText, EmptyState, ErrorNote, Field, Money, Select } from '@/components/ui';
import { queryString } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { ContractDetailModal } from './ContractDetailModal';
import { ContractSummary, contractStatus, kindLabel, name } from './shared';

/** Contracts with what was paid, what is left and what is overdue; a row opens the contract. */
export function ContractsList({ customerId, reloadKey = 0 }: { customerId?: string; reloadKey?: number }) {
  const { tr, lang } = useApp();
  const [status, setStatus] = useState('');
  const [kind, setKind] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const { data, error, loading, reload } = useApi<{ items: ContractSummary[]; total: number }>(
    `contracts${queryString({ status, kind, customerId, pageSize: '100' })}`,
  );
  useEffect(() => {
    if (reloadKey) reload();
  }, [reloadKey, reload]);
  return (
    <Card className="mt-16">
      <div className="form-grid" style={{ padding: '14px 16px 0' }}>
        <Field className="col-3" label={tr('الحالة', 'Status')}>
          <Select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">{tr('الكل', 'All')}</option>
            <option value="ACTIVE">{tr('ساري', 'Active')}</option>
            <option value="DEFAULTED">{tr('متعثر', 'Defaulted')}</option>
            <option value="COMPLETED">{tr('مسدد بالكامل', 'Paid in full')}</option>
            <option value="CANCELLED">{tr('منتهي مبكرًا', 'Terminated')}</option>
          </Select>
        </Field>
        <Field className="col-3" label={tr('النوع', 'Type')}>
          <Select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">{tr('الكل', 'All')}</option>
            <option value="DEVICE_SALE">{tr('بيع فلتر بالتقسيط', 'Filter on installments')}</option>
            <option value="MAINTENANCE">{tr('عقد صيانة', 'Maintenance contract')}</option>
          </Select>
        </Field>
      </div>
      <ErrorNote error={error} />
      <DataTable<ContractSummary>
        rows={data?.items ?? []}
        rowKey={(r) => r.id}
        loading={loading && !data}
        onRowClick={(r) => setOpenId(r.id)}
        empty={<EmptyState icon="file" title={tr('لا توجد عقود', 'No contracts')} />}
        columns={[
          { key: 'no', header: '#', width: '70px', render: (r) => r.number },
          ...(customerId ? [] : [{ key: 'customer', header: tr('العميل', 'Customer'), render: (r: ContractSummary) => <>{name(r.customer, lang)}<div className="muted">{r.customer.phone ?? r.customer.code}</div></> }]),
          { key: 'kind', header: tr('النوع', 'Type'), render: (r) => <>{kindLabel(r.kind, tr)}<div className="muted"><DateText value={r.contractDate} /> · {tr(`${r.months} شهر`, `${r.months} months`)}</div></> },
          { key: 'total', header: tr('القيمة', 'Value'), align: 'end', render: (r) => <Money value={r.totalValue} /> },
          { key: 'paid', header: tr('المدفوع', 'Paid'), align: 'end', render: (r) => <Money value={r.paid} /> },
          { key: 'unpaid', header: tr('الباقي', 'Left'), align: 'end', render: (r) => <Money value={r.unpaid} /> },
          {
            key: 'next',
            header: tr('القسط القادم', 'Next installment'),
            render: (r) => (r.nextDue ? <><DateText value={r.nextDue.dueDate} /><div className="muted"><Money value={r.nextDue.amount} /></div></> : '—'),
          },
          {
            key: 'status',
            header: tr('الحالة', 'Status'),
            render: (r) => {
              const st = contractStatus(r.status, tr);
              return (
                <div className="due-stages">
                  <Badge tone={st.tone}>{st.label}</Badge>
                  {Number(r.overdue) > 0 ? <Badge tone="danger">{tr('متأخر', 'Overdue')} <Money value={r.overdue} /></Badge> : null}
                </div>
              );
            },
          },
        ]}
      />
      {openId ? <ContractDetailModal id={openId} onClose={() => setOpenId(null)} onChanged={reload} /> : null}
    </Card>
  );
}
