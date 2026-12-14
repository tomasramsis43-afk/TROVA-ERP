'use client';

import { useMemo, useState } from 'react';
import { useApp } from '@/components/Providers';
import { Card, DataTable, DateText, EmptyState, ErrorNote, Input, Loading, Pagination } from '@/components/ui';
import { usePaged } from '@/lib/hooks';
import { queryString } from '@/lib/format';
import type { Audit } from './types';

/* ---------------- audit ---------------- */

export function AuditTab() {
  const { tr, lang } = useApp();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [entity, setEntity] = useState('');
  const [userId, setUserId] = useState('');
  const path = useMemo(() => `audit-logs${queryString({ page, pageSize, entity, userId })}`, [page, pageSize, entity, userId]);
  const { data, error, loading } = usePaged<Audit>(path);
  return (
    <Card>
      <div className="toolbar" style={{ padding: '12px 16px 0' }}>
        <Input value={entity} onChange={(e) => setEntity(e.target.value)} placeholder={tr('الكيان (مثال: Invoice)', 'Entity (e.g. Invoice)')} style={{ width: 200 }} />
        <Input value={userId} onChange={(e) => setUserId(e.target.value)} placeholder={tr('معرّف المستخدم', 'User id')} style={{ width: 260 }} dir="ltr" />
      </div>
      <ErrorNote error={error} />
      {loading && !data ? <Loading /> : null}
      {data ? (
        <>
          <DataTable<Audit>
            rows={data.items}
            rowKey={(r) => r.id}
            columns={[
              { key: 'date', header: tr('الوقت', 'Time'), render: (r) => <DateText value={r.createdAt} /> },
              { key: 'user', header: tr('المستخدم', 'User'), render: (r) => r.user?.email ?? r.userId ?? '—' },
              { key: 'action', header: tr('العملية', 'Action'), render: (r) => r.action },
              { key: 'entity', header: tr('الكيان', 'Entity'), render: (r) => `${r.entity}${r.entityId ? ' · ' + r.entityId.slice(0, 8) : ''}` },
              { key: 'reason', header: tr('السبب', 'Reason'), render: (r) => r.reason ?? '—' },
            ]}
            empty={<EmptyState title={tr('لا توجد سجلات', 'No logs')} />}
          />
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} />
        </>
      ) : null}
    </Card>
  );
}
