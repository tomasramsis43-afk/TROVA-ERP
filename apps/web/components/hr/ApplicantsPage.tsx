'use client';

import React, { useMemo, useState } from 'react';
import { useApp, useToast } from '@/components/Providers';
import { Badge, BadgeTone, Button, DateText, ErrorNote, Field, IconButton, Input, Modal, Select } from '@/components/ui';
import { ResourcePage } from '@/components/ResourcePage';
import { useApi } from '@/lib/hooks';
import { post } from '@/lib/api';
import { today } from '@/lib/format';
import type { Option } from './types';
import { useDepartmentOptions, useShiftOptions } from './shared';

const APPLICANT_TONE: Record<string, BadgeTone> = { NEW: 'info', INTERVIEW: 'warn', OFFER: 'primary', HIRED: 'ok', REJECTED: 'danger' };

function HireModal({ applicant, onClose, onDone }: { applicant: any; onClose: () => void; onDone: () => void }) {
  const { tr } = useApp();
  const toast = useToast();
  const departments = useDepartmentOptions();
  const shifts = useShiftOptions();
  const [form, setForm] = useState({
    code: '',
    hireDate: today(),
    baseSalary: '',
    jobTitle: applicant.vacancy?.title ?? '',
    departmentId: applicant.vacancy?.departmentId ?? '',
    shiftId: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = { code: form.code, hireDate: form.hireDate, baseSalary: form.baseSalary };
      if (form.jobTitle) payload.jobTitle = form.jobTitle;
      if (form.departmentId) payload.departmentId = form.departmentId;
      if (form.shiftId) payload.shiftId = form.shiftId;
      await post(`hr/applicants/${applicant.id}/hire`, payload);
      toast.success(tr('تم تعيين المتقدم وإنشاء ملف الموظف', 'Applicant hired and employee file created'));
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`${tr('تعيين', 'Hire')} ${applicant.nameAr}`}
      footer={
        <>
          <Button variant="ghost" type="button" onClick={onClose}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" form="hire-form" loading={busy} icon="save">{tr('تعيين', 'Hire')}</Button>
        </>
      }
    >
      <form id="hire-form" onSubmit={submit} className="form-grid">
        <Field label={tr('كود الموظف', 'Employee code')} required className="col-4"><Input dir="ltr" value={form.code} required onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
        <Field label={tr('تاريخ التعيين', 'Hire date')} required className="col-4"><Input type="date" dir="ltr" value={form.hireDate} required onChange={(e) => setForm({ ...form, hireDate: e.target.value })} /></Field>
        <Field label={tr('الراتب الأساسي', 'Base salary')} required className="col-4"><Input type="number" dir="ltr" min="0" step="0.01" value={form.baseSalary} required onChange={(e) => setForm({ ...form, baseSalary: e.target.value })} /></Field>
        <Field label={tr('المسمى الوظيفي', 'Job title')} className="col-4"><Input value={form.jobTitle} onChange={(e) => setForm({ ...form, jobTitle: e.target.value })} /></Field>
        <Field label={tr('القسم', 'Department')} className="col-4">
          <Select value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
            <option value="">—</option>
            {departments.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        </Field>
        <Field label={tr('الوردية', 'Shift')} className="col-4">
          <Select value={form.shiftId} onChange={(e) => setForm({ ...form, shiftId: e.target.value })}>
            <option value="">—</option>
            {shifts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        </Field>
        <ErrorNote error={error} />
      </form>
    </Modal>
  );
}

export function ApplicantsPage() {
  const { tr } = useApp();
  const [hiring, setHiring] = useState<any | null>(null);
  const [version, setVersion] = useState(0);
  const vacancies = useApi<{ items: { id: string; title: string }[] }>('hr/records/vacancies?pageSize=100');
  const vacancyOptions = useMemo(() => (vacancies.data?.items ?? []).map((v) => ({ value: v.id, label: v.title })), [vacancies.data]);
  const statusOptions: Option[] = [
    { value: 'NEW', label: tr('جديد', 'New') },
    { value: 'INTERVIEW', label: tr('مقابلة', 'Interview') },
    { value: 'OFFER', label: tr('عرض وظيفي', 'Offer') },
    { value: 'HIRED', label: tr('تم التعيين', 'Hired') },
    { value: 'REJECTED', label: tr('مرفوض', 'Rejected') },
  ];
  const statusLabel = (s: string) => statusOptions.find((o) => o.value === s)?.label ?? s;
  return (
    <>
    <ResourcePage<any>
      key={version}
      title={tr('المتقدمون', 'Applicants')}
      endpoint="hr/records/applicants"
      canDelete
      rowActions={(r) =>
        r.status === 'HIRED' || r.status === 'REJECTED' ? null : <IconButton icon="check-circle" title={tr('تعيين', 'Hire')} onClick={() => setHiring(r)} />
      }
      filters={[
        { key: 'vacancyId', label: tr('الوظيفة', 'Vacancy'), options: vacancyOptions },
        { key: 'status', label: tr('الحالة', 'Status'), options: statusOptions },
      ]}
      columns={[
        { key: 'name', header: tr('الاسم', 'Name'), render: (r) => r.nameAr },
        { key: 'vacancy', header: tr('الوظيفة', 'Vacancy'), render: (r) => r.vacancy?.title ?? '—' },
        { key: 'phone', header: tr('الهاتف', 'Phone'), render: (r) => <span dir="ltr">{r.phone ?? '—'}</span> },
        { key: 'applied', header: tr('تاريخ التقديم', 'Applied'), render: (r) => <DateText value={r.appliedAt} /> },
        { key: 'status', header: tr('الحالة', 'Status'), align: 'center', render: (r) => <Badge tone={APPLICANT_TONE[r.status] ?? 'muted'}>{statusLabel(r.status)}</Badge> },
      ]}
      fields={[
        { name: 'vacancyId', label: tr('الوظيفة', 'Vacancy'), type: 'select', required: true, hideInEdit: true, options: vacancyOptions, col: 'col-6' },
        { name: 'nameAr', label: tr('الاسم', 'Name'), required: true, col: 'col-6' },
        { name: 'phone', label: tr('الهاتف', 'Phone'), type: 'tel', col: 'col-4' },
        { name: 'email', label: tr('البريد الإلكتروني', 'Email'), type: 'email', col: 'col-4' },
        { name: 'status', label: tr('الحالة', 'Status'), type: 'select', options: statusOptions, defaultValue: 'NEW', col: 'col-4' },
        { name: 'notes', label: tr('ملاحظات', 'Notes'), type: 'textarea', col: 'col-12' },
      ]}
      createLabel={tr('متقدم جديد', 'New applicant')}
    />
    {hiring ? <HireModal applicant={hiring} onClose={() => setHiring(null)} onDone={() => { setHiring(null); setVersion((v) => v + 1); }} /> : null}
    </>
  );
}
