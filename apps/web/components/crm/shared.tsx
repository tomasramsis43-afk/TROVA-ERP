'use client';

import React, { useMemo, useState } from 'react';
import { useApp } from '@/components/Providers';
import { Badge, BadgeTone, Input, Select } from '@/components/ui';
import { useApi, useDebounced } from '@/lib/hooks';

export type Tr = (ar: string, en: string) => string;
export type Labels = Record<string, [string, string, BadgeTone?]>;

export const TICKET_TYPES: Labels = {
  COMPLAINT: ['شكوى', 'Complaint'],
  INQUIRY: ['استفسار', 'Inquiry'],
  SERVICE_REQUEST: ['طلب خدمة', 'Service request'],
  DELIVERY: ['توصيل', 'Delivery'],
  PRODUCT_QUALITY: ['جودة صنف', 'Product quality'],
  BILLING: ['حساب وفواتير', 'Billing'],
};
export const PRIORITIES: Labels = {
  LOW: ['منخفضة', 'Low', 'muted'],
  MEDIUM: ['متوسطة', 'Medium', 'info'],
  HIGH: ['عالية', 'High', 'warn'],
  URGENT: ['عاجلة', 'Urgent', 'danger'],
};
export const TICKET_STATUSES: Labels = {
  OPEN: ['مفتوحة', 'Open', 'primary'],
  IN_PROGRESS: ['قيد التنفيذ', 'In progress', 'info'],
  WAITING: ['بانتظار العميل', 'Waiting', 'warn'],
  RESOLVED: ['تم الحل', 'Resolved', 'ok'],
  CLOSED: ['مغلقة', 'Closed', 'muted'],
};
export const LEAD_STAGES: Labels = {
  NEW: ['جديد', 'New', 'primary'],
  CONTACTED: ['تم التواصل', 'Contacted', 'info'],
  QUALIFIED: ['مهتم', 'Qualified', 'info'],
  PROPOSAL: ['عرض سعر', 'Proposal', 'warn'],
  WON: ['تم التعاقد', 'Won', 'ok'],
  LOST: ['لم يتم', 'Lost', 'danger'],
};
export const LEAD_SOURCES: Labels = {
  REPRESENTATIVE: ['مندوب', 'Representative'],
  PHONE: ['اتصال', 'Phone'],
  WHATSAPP: ['واتساب', 'WhatsApp'],
  WEBSITE: ['الموقع', 'Website'],
  REFERRAL: ['ترشيح', 'Referral'],
  OTHER: ['أخرى', 'Other'],
};
export const ACTIVITY_TYPES: Labels = {
  CALL: ['مكالمة', 'Call'],
  WHATSAPP: ['واتساب', 'WhatsApp'],
  VISIT: ['زيارة', 'Visit'],
  MEETING: ['اجتماع', 'Meeting'],
  TASK: ['مهمة', 'Task'],
  NOTE: ['ملاحظة', 'Note'],
};

export const label = (map: Labels, key: string, tr: Tr) => (map[key] ? tr(map[key][0], map[key][1]) : key);
export const options = (map: Labels, tr: Tr) => Object.keys(map).map((k) => ({ value: k, label: label(map, k, tr) }));

export function Tag({ map, value }: { map: Labels; value: string }) {
  const { tr } = useApp();
  return <Badge tone={map[value]?.[2] ?? 'muted'}>{label(map, value, tr)}</Badge>;
}

export function endOfToday(): string {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d.toISOString();
}

export function useAssigneeOptions() {
  const { data } = useApi<{ id: string; fullName: string }[]>('crm/assignees');
  return useMemo(() => (data ?? []).map((u) => ({ value: u.id, label: u.fullName })), [data]);
}

export interface CustomerRef {
  id: string;
  code: string;
  nameAr: string;
  phone?: string | null;
}

/** Search-as-you-type customer selector; the list endpoint is paged, so a plain select cannot hold every customer. */
export function CustomerPicker({ value, onChange }: { value: CustomerRef | null; onChange: (c: CustomerRef | null) => void }) {
  const { tr } = useApp();
  const [q, setQ] = useState('');
  const debounced = useDebounced(q, 300).trim();
  const { data } = useApi<{ items: CustomerRef[] }>(debounced ? `customers?q=${encodeURIComponent(debounced)}&pageSize=10` : null);
  const found = data?.items ?? [];
  const list = value && !found.some((c) => c.id === value.id) ? [value, ...found] : found;
  return (
    <div style={{ display: 'flex', gap: 8 }}>
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr('بحث بالاسم أو الكود أو الهاتف', 'Name, code or phone')} aria-label={tr('بحث عن عميل', 'Search customer')} />
      <Select value={value?.id ?? ''} onChange={(e) => onChange(list.find((c) => c.id === e.target.value) ?? null)} aria-label={tr('العميل', 'Customer')}>
        <option value="">{tr('اختر العميل', 'Choose customer')}</option>
        {list.map((c) => (
          <option key={c.id} value={c.id}>{c.code} · {c.nameAr}</option>
        ))}
      </Select>
    </div>
  );
}
