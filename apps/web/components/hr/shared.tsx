'use client';
import { useMemo } from 'react';
import { useApp } from '@/components/Providers';
import { Badge } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import type { Option, EmployeeRow } from './types';

export function useEmployeeOptions(): Option[] {
  const { data } = useApi<{ items: EmployeeRow[] }>('hr/employees?pageSize=100');
  return useMemo(() => (data?.items ?? []).map((e) => ({ value: e.id, label: `${e.code} · ${e.nameAr}` })), [data]);
}

export function useDepartmentOptions(): Option[] {
  const { data } = useApi<{ items: { id: string; code: string; nameAr: string }[] }>('hr/records/departments?pageSize=100');
  return useMemo(() => (data?.items ?? []).map((d) => ({ value: d.id, label: d.nameAr })), [data]);
}

export function useName() {
  const { lang } = useApp();
  return (r: { nameAr?: string; nameEn?: string | null } | null | undefined) => (r ? (lang === 'ar' ? r.nameAr : r.nameEn || r.nameAr) ?? '' : '');
}

export function activeBadge(active: boolean, tr: (a: string, e: string) => string) {
  return active ? <Badge tone="ok">{tr('نشط', 'Active')}</Badge> : <Badge tone="muted">{tr('موقوف', 'Inactive')}</Badge>;
}

export const TIME_ONLY = /^\d{1,2}:\d{2}(:\d{2})?$/;

export function useShiftOptions(): Option[] {
  const { data } = useApi<{ items: { id: string; nameAr: string; startTime: string; endTime: string }[] }>('hr/records/shifts?pageSize=100');
  return useMemo(() => (data?.items ?? []).map((x) => ({ value: x.id, label: `${x.nameAr} (${x.startTime}-${x.endTime})` })), [data]);
}
