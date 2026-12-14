'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp, useConfirm, useToast } from '@/components/Providers';
import { Badge, Button, Card, Check, DataTable, DateText, DetailGrid, EmptyState, ErrorNote, Field, IconButton, Input, Loading, Modal, PageHeader, Pagination, Select, Tabs, Textarea } from '@/components/ui';
import { useApi, useOptions, usePaged } from '@/lib/hooks';
import { api, get, post, patch, put } from '@/lib/api';
import { queryString } from '@/lib/format';

interface User { id: string; email: string; fullName: string; isActive: boolean; locale: string; branch: { id: string; code: string; nameAr: string; nameEn: string } | null; roles: { role: { code: string; nameAr: string; nameEn: string } }[]; updatedAt: string; branchId?: string | null; partyType?: string | null; partyId?: string | null; deletedAt?: string | null }
interface UserDetail extends User { branchId: string | null; partyType: string | null; partyId: string | null; deletedAt: string | null }
interface UserSession { id: string; ip: string; userAgent: string; createdAt: string; expiresAt: string }
interface SessionList { items: UserSession[]; total: number }
interface ResetResult { ok: true; token: string; expiresAt: string }
interface Role { id: string; code: string; nameAr: string; nameEn: string; isSystem: boolean; userCount: number; permissionCodes: string[] }
interface Perm { id: string; code: string; description: string | null }
interface Setting { key: string; value: unknown }
interface Period { id: string; name: string; startDate: string; endDate: string; status: string; _count?: { entries: number } }
interface Audit { id: string; userId: string | null; action: string; entity: string; entityId: string | null; createdAt: string; user?: { email: string } | null; newData?: unknown; reason?: string | null }

export default function AdminPage() {
  const { tr, lang } = useApp();
  const [tab, setTab] = useState<'company' | 'users' | 'roles' | 'settings' | 'periods' | 'audit'>('company');
  return (
    <>
      <PageHeader title={tr('الإدارة والصلاحيات', 'Administration & permissions')} sub={tr('بيانات الشركة والمستخدمون والأدوار والإعدادات والفترات والرقابة', 'Company profile, users, roles, settings, fiscal periods and audit')} />
      <div style={{ marginBottom: 16 }}>
        <Tabs value={tab} onChange={setTab} tabs={[
          { id: 'company', label: tr('بيانات الشركة', 'Company profile') },
          { id: 'users', label: tr('المستخدمون', 'Users') },
          { id: 'roles', label: tr('الأدوار', 'Roles') },
          { id: 'settings', label: tr('الإعدادات', 'Settings') },
          { id: 'periods', label: tr('الفترات المالية', 'Fiscal periods') },
          { id: 'audit', label: tr('سجل الرقابة', 'Audit log') },
        ]} />
      </div>
      {tab === 'company' ? <CompanyTab /> : null}
      {tab === 'users' ? <UsersTab /> : null}
      {tab === 'roles' ? <RolesTab /> : null}
      {tab === 'settings' ? <SettingsTab /> : null}
      {tab === 'periods' ? <PeriodsTab /> : null}
      {tab === 'audit' ? <AuditTab /> : null}
    </>
  );
}

/* ---------------- company profile ---------------- */

/** Downscales the picked logo so the stored data URL stays small (settings are cached with the session). */
function resizeLogo(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('The file is not a valid image'));
      img.onload = () => {
        const max = 320;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas is not available'));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function CompanyTab() {
  const { tr } = useApp();
  const toast = useToast();
  const { data, error, loading, reload } = useApi<Setting[]>('settings');
  const [form, setForm] = useState({
    nameAr: '',
    nameEn: '',
    address: '',
    phone: '',
    taxNumber: '',
    logo: '',
    vatEnabled: true,
    vatRate: '14',
  });
  const [busy, setBusy] = useState(false);
  const [ferr, setFerr] = useState<string | null>(null);
  const logoInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const map = new Map((data ?? []).map((s) => [s.key, s.value]));
    const str = (key: string, fallback = '') => {
      const v = map.get(key);
      return v === undefined || v === null ? fallback : typeof v === 'string' ? v : String(v);
    };
    const enabled = map.get('vat.enabled');
    const rate = Number(map.get('vat.rate') ?? 0.14);
    setForm({
      nameAr: str('company.nameAr'),
      nameEn: str('company.nameEn'),
      address: str('company.address'),
      phone: str('company.phone'),
      taxNumber: str('company.taxNumber'),
      logo: str('company.logo'),
      vatEnabled: enabled === undefined ? false : enabled === true || enabled === 'true',
      vatRate: String(Math.round((Number.isFinite(rate) && rate > 0 ? rate : 0.14) * 10000) / 100),
    });
  }, [data]);

  async function pickLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFerr(null);
    try {
      const dataUrl = await resizeLogo(file);
      setForm((f) => ({ ...f, logo: dataUrl }));
    } catch (err) {
      setFerr((err as Error).message);
    } finally {
      if (logoInput.current) logoInput.current.value = '';
    }
  }

  async function save() {
    const percent = Number(form.vatRate);
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
      setFerr(tr('نسبة الضريبة يجب أن تكون بين 0 و 100', 'The VAT rate must be between 0 and 100'));
      return;
    }
    setBusy(true); setFerr(null);
    try {
      const settings = [
        { key: 'company.nameAr', value: form.nameAr },
        { key: 'company.nameEn', value: form.nameEn },
        { key: 'company.address', value: form.address },
        { key: 'company.phone', value: form.phone },
        { key: 'company.taxNumber', value: form.taxNumber },
        { key: 'company.logo', value: form.logo },
        { key: 'vat.enabled', value: form.vatEnabled },
        { key: 'vat.rate', value: Math.round(percent * 100) / 10000 },
      ];
      await put('settings', { settings });
      toast.success(tr('تم حفظ بيانات الشركة', 'Company profile saved'));
      reload();
    } catch (err) { setFerr((err as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <Card>
      <ErrorNote error={error} />
      {loading && !data ? <Loading /> : null}
      {data ? (
        <>
          <div className="form-grid" style={{ padding: 16 }}>
            <Field label={tr('اسم الشركة بالعربية', 'Company name (Arabic)')} required className="col-6">
              <Input value={form.nameAr} onChange={(e) => setForm({ ...form, nameAr: e.target.value })} />
            </Field>
            <Field label={tr('اسم الشركة بالإنجليزية', 'Company name (English)')} className="col-6">
              <Input value={form.nameEn} dir="ltr" onChange={(e) => setForm({ ...form, nameEn: e.target.value })} />
            </Field>
            <Field label={tr('العنوان', 'Address')} className="col-8">
              <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </Field>
            <Field label={tr('الهاتف', 'Phone')} className="col-4">
              <Input value={form.phone} dir="ltr" onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </Field>
            <Field label={tr('الرقم الضريبي', 'Tax number')} className="col-4">
              <Input value={form.taxNumber} dir="ltr" onChange={(e) => setForm({ ...form, taxNumber: e.target.value })} />
            </Field>
            <Field label={tr('الشعار', 'Logo')} hint={tr('يفضل صورة مربعة أو أفقية بخلفية شفافة', 'A square or horizontal image with a transparent background works best')} className="col-8">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <input ref={logoInput} type="file" accept="image/*" style={{ display: 'none' }} onChange={pickLogo} />
                {form.logo ? (
                  <img src={form.logo} alt="logo" style={{ maxHeight: 56, maxWidth: 160, objectFit: 'contain', border: '1px solid var(--line)', borderRadius: 8, padding: 4, background: '#fff' }} />
                ) : (
                  <span className="muted">{tr('لا يوجد شعار', 'No logo')}</span>
                )}
                <Button type="button" variant="soft" size="sm" icon="upload" onClick={() => logoInput.current?.click()}>
                  {tr('اختيار شعار', 'Choose logo')}
                </Button>
                {form.logo ? (
                  <Button type="button" variant="danger-ghost" size="sm" icon="trash" onClick={() => setForm({ ...form, logo: '' })}>
                    {tr('إزالة', 'Remove')}
                  </Button>
                ) : null}
              </div>
            </Field>
            <Field label={tr('ضريبة القيمة المضافة', 'Value added tax')} className="col-4">
              <Check checked={form.vatEnabled} onChange={(v) => setForm({ ...form, vatEnabled: v })} label={tr('مفعّلة افتراضيًا', 'Enabled by default')} />
            </Field>
            <Field label={tr('نسبة الضريبة %', 'VAT rate %')} hint={tr('تُطبق على الفواتير الجديدة ويمكن تعطيلها لكل فاتورة', 'Applied to new invoices and can be turned off per invoice')} className="col-4">
              <Input type="number" min="0" max="100" step="0.01" dir="ltr" value={form.vatRate} onChange={(e) => setForm({ ...form, vatRate: e.target.value })} />
            </Field>
          </div>
          <div style={{ padding: 16, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <Button loading={busy} onClick={save} icon="save">{tr('حفظ بيانات الشركة', 'Save company profile')}</Button>
            <span className="muted" style={{ fontSize: 12 }}>
              {tr('تظهر هذه البيانات تلقائيًا في الفواتير والتقارير المطبوعة.', 'These details appear automatically on printed invoices and reports.')}
            </span>
          </div>
          <ErrorNote error={ferr} />
        </>
      ) : null}
    </Card>
  );
}

/* ---------------- users ---------------- */

function UsersTab() {
  const { tr, lang } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [showDeleted, setShowDeleted] = useState(false);
  const [creating, setCreating] = useState(false);
  const [statusTarget, setStatusTarget] = useState<User | null>(null);
  const [editing, setEditing] = useState<User | null>(null);
  const [editForm, setEditForm] = useState({ fullName: '', email: '', locale: 'ar', branchId: '', partyType: '', partyId: '', expectedUpdatedAt: '' });
  const [rolesTarget, setRolesTarget] = useState<User | null>(null);
  const [rolesForm, setRolesForm] = useState({ roleCodes: [] as string[], reason: '' });
  const [resetTarget, setResetTarget] = useState<User | null>(null);
  const [resetForm, setResetForm] = useState({ reason: '' });
  const [resetResult, setResetResult] = useState<ResetResult | null>(null);
  const [createdInvite, setCreatedInvite] = useState<ResetResult | null>(null);
  const [sessionsTarget, setSessionsTarget] = useState<User | null>(null);
  const [sessions, setSessions] = useState<SessionList | null>(null);
  const [revokeReason, setRevokeReason] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [restoreTarget, setRestoreTarget] = useState<User | null>(null);
  const [restoreReason, setRestoreReason] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const roles = useApi<Role[]>('roles');
  const branches = useOptions<{ id: string; code: string; nameAr: string; nameEn: string }>(
    'branches?pageSize=100',
    (b) => ({ value: b.id, label: `${b.code} · ${lang === 'ar' ? b.nameAr : b.nameEn}` }),
  );
  const customers = useOptions<{ id: string; code: string; nameAr: string }>('customers?pageSize=200', (c) => ({ value: c.id, label: `${c.code} - ${c.nameAr}` }));
  const suppliers = useOptions<{ id: string; code: string; nameAr: string }>('suppliers?pageSize=200', (s) => ({ value: s.id, label: `${s.code} - ${s.nameAr}` }));
  const { data, error, loading, reload } = usePaged<User>(`users${queryString({ page, pageSize, includeDeleted: showDeleted || undefined })}`);
  useEffect(() => { if (refreshKey) reload(); }, [refreshKey]); // eslint-disable-line
  const [form, setForm] = useState({ email: '', fullName: '', password: '', invite: false, roleCodes: [] as string[], branchId: '', partyType: '', partyId: '' });
  useEffect(() => { if (creating) setForm({ email: '', fullName: '', password: '', invite: false, roleCodes: [], branchId: '', partyType: '', partyId: '' }); }, [creating]);
  const [statusForm, setStatusForm] = useState({ isActive: true, reason: '' });
  const [busy, setBusy] = useState(false);
  const [ferr, setFerr] = useState<string | null>(null);

  async function createUser(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setFerr(null);
    try {
      const { invite, ...payload } = form;
      const created = await post<{ id: string; inviteToken?: string; inviteExpiresAt?: string }>('users', {
        ...payload,
        ...(invite ? { password: undefined } : {}),
        ...(form.branchId ? {} : { branchId: undefined }),
        partyType: form.partyType || undefined,
        partyId: form.partyId || undefined,
      });
      if (created.inviteToken) {
        setCreatedInvite({ ok: true, token: created.inviteToken, expiresAt: created.inviteExpiresAt ?? '' });
      } else {
        toast.success(tr('تم إنشاء المستخدم', 'User created'));
      }
      setCreating(false);
      setRefreshKey((n) => n + 1);
    } catch (err) { setFerr((err as Error).message); }
    finally { setBusy(false); }
  }

  async function changeStatus() {
    if (!statusTarget) return;
    setBusy(true); setFerr(null);
    try {
      await patch(`users/${statusTarget.id}/status`, statusForm);
      toast.success(tr('تم تحديث الحالة', 'Status updated'));
      setStatusTarget(null);
      setRefreshKey((n) => n + 1);
    } catch (err) { setFerr((err as Error).message); }
    finally { setBusy(false); }
  }

  async function openEdit(user: User) {
    setFerr(null);
    setEditing(user);
    setEditForm({ fullName: '', email: '', locale: 'ar', branchId: '', partyType: '', partyId: '', expectedUpdatedAt: '' });
    setLoadingDetail(true);
    try {
      // The detail endpoint carries updatedAt for optimistic concurrency plus the portal/branch fields.
      const detail = await get<UserDetail>(`users/${user.id}`);
      setEditForm({
        fullName: detail.fullName,
        email: detail.email,
        locale: detail.locale || 'ar',
        branchId: detail.branchId || '',
        partyType: detail.partyType || '',
        partyId: detail.partyId || '',
        expectedUpdatedAt: detail.updatedAt || '',
      });
    } catch (err) { setFerr((err as Error).message); }
    finally { setLoadingDetail(false); }
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing || !editForm.expectedUpdatedAt) return;
    setBusy(true); setFerr(null);
    try {
      await patch(`users/${editing.id}`, {
        fullName: editForm.fullName,
        email: editForm.email,
        locale: editForm.locale,
        branchId: editForm.branchId || null,
        partyType: editForm.partyType || null,
        partyId: editForm.partyId || null,
        expectedUpdatedAt: editForm.expectedUpdatedAt,
      });
      toast.success(tr('تم تحديث المستخدم', 'User updated'));
      setEditing(null);
      setRefreshKey((n) => n + 1);
    } catch (err) { setFerr((err as Error).message); }
    finally { setBusy(false); }
  }

  function openRoles(user: User) {
    setFerr(null);
    setRolesTarget(user);
    setRolesForm({ roleCodes: user.roles.map((x) => x.role.code), reason: '' });
  }

  async function saveRoles() {
    if (!rolesTarget) return;
    if (!rolesForm.reason.trim()) { setFerr(tr('السبب مطلوب', 'Reason is required')); return; }
    setBusy(true); setFerr(null);
    try {
      await patch(`users/${rolesTarget.id}/roles`, { roleCodes: rolesForm.roleCodes, reason: rolesForm.reason });
      toast.success(tr('تم تحديث الأدوار', 'Roles updated'));
      setRolesTarget(null);
      setRefreshKey((n) => n + 1);
    } catch (err) { setFerr((err as Error).message); }
    finally { setBusy(false); }
  }

  function openReset(user: User) {
    setFerr(null);
    setResetTarget(user);
    setResetForm({ reason: '' });
    setResetResult(null);
  }

  function closeReset() {
    // The one-time password must never survive closing the dialog.
    setResetResult(null);
    setResetTarget(null);
    setResetForm({ reason: '' });
    setFerr(null);
  }

  async function resetPassword() {
    if (!resetTarget) return;
    if (!resetForm.reason.trim()) { setFerr(tr('السبب مطلوب', 'Reason is required')); return; }
    setBusy(true); setFerr(null);
    try {
      setResetResult(await post<ResetResult>(`users/${resetTarget.id}/reset-password`, { reason: resetForm.reason }));
      toast.success(tr('تم إنشاء رابط إعادة التعيين', 'Password reset link created'));
    } catch (err) { setFerr((err as Error).message); }
    finally { setBusy(false); }
  }

  async function openSessions(user: User) {
    setFerr(null);
    setSessionsTarget(user);
    setSessions(null);
    setRevokeReason('');
    setLoadingSessions(true);
    try {
      setSessions(await get<SessionList>(`users/${user.id}/sessions`));
    } catch (err) { setFerr((err as Error).message); }
    finally { setLoadingSessions(false); }
  }

  async function revokeSessions() {
    if (!sessionsTarget) return;
    if (!revokeReason.trim()) { setFerr(tr('السبب مطلوب', 'Reason is required')); return; }
    const ok = await confirm({
      title: tr('إنهاء جميع الجلسات', 'Revoke all sessions'),
      message: tr('سيتم تسجيل خروج المستخدم من جميع الأجهزة. لا يمكن التراجع عن هذا الإجراء.', 'The user will be signed out of every device. This cannot be undone.'),
      confirmLabel: tr('إنهاء الجلسات', 'Revoke sessions'),
      danger: true,
    });
    if (!ok) return;
    setBusy(true); setFerr(null);
    try {
      const res = await api<{ revoked: number }>(`users/${sessionsTarget.id}/sessions`, { method: 'DELETE', body: JSON.stringify({ reason: revokeReason }) });
      toast.success(tr(`تم إنهاء ${res.revoked} جلسة`, `Revoked ${res.revoked} sessions`));
      setSessions({ items: [], total: 0 });
    } catch (err) { setFerr((err as Error).message); }
    finally { setBusy(false); }
  }

  async function deleteUser() {
    if (!deleteTarget) return;
    if (!deleteReason.trim()) { setFerr(tr('السبب مطلوب', 'Reason is required')); return; }
    const ok = await confirm({
      title: tr('حذف المستخدم', 'Delete user'),
      message: tr('سيتم حذف المستخدم وإنهاء جلساته. يمكنك استعادته لاحقًا من عرض المحذوفين.', 'The user will be deleted and signed out. You can restore them later from deleted users.'),
      confirmLabel: tr('حذف', 'Delete'),
      danger: true,
    });
    if (!ok) return;
    setBusy(true); setFerr(null);
    try {
      // del() cannot send a body; the reason is required by the soft-delete endpoint.
      await api<User>(`users/${deleteTarget.id}`, { method: 'DELETE', body: JSON.stringify({ reason: deleteReason }) });
      toast.success(tr('تم حذف المستخدم', 'User deleted'));
      setDeleteTarget(null);
      setDeleteReason('');
      setRefreshKey((n) => n + 1);
    } catch (err) { setFerr((err as Error).message); }
    finally { setBusy(false); }
  }

  async function restoreUser() {
    if (!restoreTarget) return;
    if (!restoreReason.trim()) { setFerr(tr('السبب مطلوب', 'Reason is required')); return; }
    setBusy(true); setFerr(null);
    try {
      await post(`users/${restoreTarget.id}/restore`, { reason: restoreReason });
      toast.success(tr('تمت استعادة المستخدم', 'User restored'));
      setRestoreTarget(null);
      setRestoreReason('');
      setRefreshKey((n) => n + 1);
    } catch (err) { setFerr((err as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <>
      <div className="page-actions" style={{ marginBottom: 12 }}>
        <Check checked={showDeleted} onChange={(v) => { setShowDeleted(v); setPage(1); }} label={tr('عرض المحذوفين', 'Show deleted')} />
        <span className="spacer" style={{ flex: 1 }} />
        <Button icon="plus" onClick={() => setCreating(true)}>{tr('مستخدم جديد', 'New user')}</Button>
      </div>
      <Card>
        <ErrorNote error={error} />
        {loading && !data ? <Loading /> : null}
        {data ? (
          <>
            <DataTable<User>
              rows={data.items}
              rowKey={(r) => r.id}
              columns={[
                { key: 'email', header: tr('البريد', 'Email'), render: (r) => r.email },
                { key: 'name', header: tr('الاسم', 'Name'), render: (r) => r.fullName },
                { key: 'roles', header: tr('الأدوار', 'Roles'), render: (r) => r.roles.map((x) => x.role.code).join(', ') },
                { key: 'branch', header: tr('الفرع', 'Branch'), render: (r) => (r.branch ? (lang === 'ar' ? r.branch.nameAr : r.branch.nameEn) : tr('كل الفروع', 'All branches')) },
                { key: 'status', header: tr('الحالة', 'Status'), align: 'center', render: (r) => (r.deletedAt ? <Badge tone="muted">{tr('محذوف', 'Deleted')}</Badge> : (r.isActive ? <Badge tone="ok">{tr('نشط', 'Active')}</Badge> : <Badge tone="danger">{tr('موقوف', 'Inactive')}</Badge>)) },
                {
                  key: 'actions',
                  header: '',
                  align: 'end',
                  width: '1%',
                  render: (r) => r.deletedAt ? (
                    <>
                      <IconButton icon="refresh" title={tr('استعادة المستخدم', 'Restore user')} onClick={() => { setRestoreTarget(r); setRestoreReason(''); setFerr(null); }} />
                      <IconButton icon="eye" title={tr('الجلسات', 'Sessions')} onClick={() => openSessions(r)} />
                    </>
                  ) : (
                    <>
                      <IconButton icon="lock" title={tr('تغيير الحالة', 'Change status')} onClick={() => { setStatusTarget(r); setStatusForm({ isActive: !r.isActive, reason: '' }); setFerr(null); }} />
                      <IconButton icon="user" title={tr('تعديل المستخدم', 'Edit user')} onClick={() => openEdit(r)} />
                      <IconButton icon="shield" title={tr('الأدوار', 'Roles')} onClick={() => openRoles(r)} />
                      <IconButton icon="key" title={tr('إعادة تعيين كلمة المرور', 'Reset password')} onClick={() => openReset(r)} />
                      <IconButton icon="eye" title={tr('الجلسات', 'Sessions')} onClick={() => openSessions(r)} />
                      <IconButton icon="trash" danger title={tr('حذف المستخدم', 'Delete user')} onClick={() => { setDeleteTarget(r); setDeleteReason(''); setFerr(null); }} />
                    </>
                  ),
                },
              ]}
              empty={<EmptyState title={tr('لا توجد مستخدمون', 'No users')} />}
            />
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} />
          </>
        ) : null}
      </Card>

      <Modal open={creating} onClose={() => setCreating(false)} title={tr('مستخدم جديد', 'New user')} footer={
        <>
          <Button variant="ghost" onClick={() => setCreating(false)}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" form="u-form" loading={busy} icon="save">{tr('حفظ', 'Save')}</Button>
        </>
      }>
        <form id="u-form" onSubmit={createUser}>
          <div className="form-grid">
            <Field label={tr('البريد', 'Email')} required className="col-6"><Input type="email" value={form.email} required onChange={(e) => setForm({ ...form, email: e.target.value })} dir="ltr" /></Field>
            <Field label={tr('الاسم', 'Full name')} required className="col-6"><Input value={form.fullName} required onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></Field>
            <Field label={tr('كلمة المرور', 'Password')} required={!form.invite} className="col-6">
              {form.invite ? (
                <Input value={tr('سيُرسل رابط إعداد كلمة المرور', 'A password setup link will be sent')} disabled />
              ) : (
                <Input type="password" value={form.password} required onChange={(e) => setForm({ ...form, password: e.target.value })} dir="ltr" />
              )}
            </Field>
            <Field label={tr('طريقة الدخول', 'Access setup')} className="col-6">
              <Check checked={form.invite} onChange={(v) => setForm({ ...form, invite: v })} label={tr('دعوة برابط لمرة واحدة', 'Invite with a one-time link')} />
            </Field>
            <Field label={tr('الأدوار', 'Roles')} required className="col-6">
              <Select multiple value={form.roleCodes} onChange={(e) => setForm({ ...form, roleCodes: Array.from((e.target as HTMLSelectElement).selectedOptions).map((o) => o.value) })} style={{ height: 120 }}>
                {(roles.data ?? []).map((r) => <option key={r.id} value={r.code}>{r.code} · {lang === 'ar' ? r.nameAr : r.nameEn}</option>)}
              </Select>
            </Field>
            <Field label={tr('الفرع', 'Branch')} className="col-6">
              <Select value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })}>
                <option value="">{tr('كل الفروع (مدير نظام)', 'All branches (system admin)')}</option>
                {branches.options.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
              </Select>
            </Field>
            <Field label={tr('نوع البوابة', 'Portal type')} className="col-6">
              <Select value={form.partyType} onChange={(e) => setForm({ ...form, partyType: e.target.value, partyId: '' })}>
                <option value="">{tr('ليس مستخدم بوابة', 'Not a portal user')}</option>
                <option value="CUSTOMER">{tr('عميل', 'Customer')}</option>
                <option value="SUPPLIER">{tr('مورد', 'Supplier')}</option>
              </Select>
            </Field>
            {form.partyType ? (
              <Field label={tr('الطرف', 'Party')} className="col-6">
                <Select value={form.partyId} onChange={(e) => setForm({ ...form, partyId: e.target.value })}>
                  <option value="">{tr('اختر…', 'Choose…')}</option>
                  {(form.partyType === 'CUSTOMER' ? customers.options : suppliers.options).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </Select>
              </Field>
            ) : null}
          </div>
          <ErrorNote error={ferr} />
        </form>
      </Modal>

      <Modal open={Boolean(statusTarget)} onClose={() => setStatusTarget(null)} title={tr('تغيير حالة المستخدم', 'Change user status')} footer={
        <>
          <Button variant="ghost" onClick={() => setStatusTarget(null)}>{tr('إلغاء', 'Cancel')}</Button>
          <Button loading={busy} onClick={changeStatus}>{tr('حفظ', 'Save')}</Button>
        </>
      }>
        <div className="form-grid">
          <Field label={tr('نشط', 'Active')} className="col-4">
            <Select value={statusForm.isActive ? 'yes' : 'no'} onChange={(e) => setStatusForm({ ...statusForm, isActive: e.target.value === 'yes' })}>
              <option value="yes">{tr('نعم', 'Yes')}</option>
              <option value="no">{tr('لا', 'No')}</option>
            </Select>
          </Field>
          <Field label={tr('السبب', 'Reason')} required className="col-8"><Textarea value={statusForm.reason} onChange={(e) => setStatusForm({ ...statusForm, reason: e.target.value })} /></Field>
        </div>
        <ErrorNote error={ferr} />
      </Modal>

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={tr('تعديل المستخدم', 'Edit user')} footer={
        <>
          <Button variant="ghost" onClick={() => setEditing(null)}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" form="ue-form" loading={busy || loadingDetail} disabled={!editForm.expectedUpdatedAt} icon="save">{tr('حفظ', 'Save')}</Button>
        </>
      }>
        {loadingDetail ? <Loading /> : (
          <form id="ue-form" onSubmit={saveEdit}>
            <div className="form-grid">
              <Field label={tr('الاسم', 'Full name')} required className="col-6"><Input value={editForm.fullName} required onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })} /></Field>
              <Field label={tr('البريد', 'Email')} required className="col-6"><Input type="email" dir="ltr" value={editForm.email} required onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} /></Field>
              <Field label={tr('اللغة', 'Locale')} className="col-6">
                <Select value={editForm.locale} onChange={(e) => setEditForm({ ...editForm, locale: e.target.value })}>
                  <option value="ar">{tr('العربية', 'Arabic')}</option>
                  <option value="en">{tr('الإنجليزية', 'English')}</option>
                </Select>
              </Field>
              <Field label={tr('الفرع', 'Branch')} className="col-6">
                <Select value={editForm.branchId} onChange={(e) => setEditForm({ ...editForm, branchId: e.target.value })}>
                  <option value="">{tr('كل الفروع (مدير نظام)', 'All branches (system admin)')}</option>
                  {branches.options.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
                </Select>
              </Field>
              <Field label={tr('نوع البوابة', 'Portal type')} className="col-6">
                <Select value={editForm.partyType} onChange={(e) => setEditForm({ ...editForm, partyType: e.target.value, partyId: '' })}>
                  <option value="">{tr('ليس مستخدم بوابة', 'Not a portal user')}</option>
                  <option value="CUSTOMER">{tr('عميل', 'Customer')}</option>
                  <option value="SUPPLIER">{tr('مورد', 'Supplier')}</option>
                </Select>
              </Field>
              {editForm.partyType ? (
                <Field label={tr('الطرف', 'Party')} className="col-6">
                  <Select value={editForm.partyId} onChange={(e) => setEditForm({ ...editForm, partyId: e.target.value })}>
                    <option value="">{tr('اختر…', 'Choose…')}</option>
                    {(editForm.partyType === 'CUSTOMER' ? customers.options : suppliers.options).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </Select>
                </Field>
              ) : null}
            </div>
            <ErrorNote error={ferr} />
          </form>
        )}
      </Modal>

      <Modal open={Boolean(rolesTarget)} onClose={() => setRolesTarget(null)} title={tr('أدوار المستخدم', 'User roles')} size="lg" footer={
        <>
          <Button variant="ghost" onClick={() => setRolesTarget(null)}>{tr('إلغاء', 'Cancel')}</Button>
          <Button loading={busy} onClick={saveRoles} icon="save">{tr('حفظ', 'Save')}</Button>
        </>
      }>
        <div className="form-grid">
          <Field label={tr('الأدوار', 'Roles')} className="col-12">
            <Select multiple value={rolesForm.roleCodes} onChange={(e) => setRolesForm({ ...rolesForm, roleCodes: Array.from((e.target as HTMLSelectElement).selectedOptions).map((o) => o.value) })} style={{ height: 140 }}>
              {(roles.data ?? []).map((r) => <option key={r.id} value={r.code}>{r.code} · {lang === 'ar' ? r.nameAr : r.nameEn}</option>)}
            </Select>
          </Field>
          <Field label={tr('السبب', 'Reason')} required className="col-12"><Textarea value={rolesForm.reason} onChange={(e) => setRolesForm({ ...rolesForm, reason: e.target.value })} /></Field>
        </div>
        <ErrorNote error={ferr} />
      </Modal>

      <Modal open={Boolean(resetTarget)} onClose={closeReset} title={tr('إعادة تعيين كلمة المرور', 'Reset password')} footer={
        resetResult ? (
          <Button onClick={closeReset}>{tr('تم', 'Done')}</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={closeReset}>{tr('إلغاء', 'Cancel')}</Button>
            <Button loading={busy} onClick={resetPassword} icon="key">{tr('إنشاء كلمة مرور', 'Generate password')}</Button>
          </>
        )
      }>
        {resetResult ? (
          <>
            <div className="alert warn" style={{ marginBottom: 12 }}>
              {tr('أرسل هذا الرابط إلى المستخدم ليضع كلمة المرور بنفسه. سيظهر مرة واحدة فقط ولن يظهر مجددًا بعد إغلاق النافذة.', 'Send this link to the user so they can choose their own password. It is shown once and will not be shown again after closing this dialog.')}
            </div>
            <Field label={tr('رابط إعادة التعيين', 'Password reset link')} hint={<>{tr('ينتهي في', 'Expires at')} <DateText value={resetResult.expiresAt} time /></>}>
              <Input dir="ltr" readOnly value={`${typeof window === 'undefined' ? '' : window.location.origin}/reset-password?token=${encodeURIComponent(resetResult.token)}`} />
            </Field>
          </>
        ) : (
          <>
            <p className="muted" style={{ marginTop: 0 }}>
              {tr('سيتم إنشاء رابط إعادة تعيين لمرة واحدة، وسيظهر مرة واحدة فقط.', 'A one-time password reset link will be generated and displayed only once.')}
            </p>
            <Field label={tr('السبب', 'Reason')} required><Textarea value={resetForm.reason} onChange={(e) => setResetForm({ ...resetForm, reason: e.target.value })} /></Field>
            <ErrorNote error={ferr} />
          </>
        )}
      </Modal>

      <Modal open={Boolean(sessionsTarget)} onClose={() => setSessionsTarget(null)} title={tr('جلسات المستخدم', 'User sessions')} size="lg" footer={
        <>
          <Button variant="ghost" onClick={() => setSessionsTarget(null)}>{tr('إغلاق', 'Close')}</Button>
          <Button variant="danger-ghost" loading={busy} disabled={!sessions?.total} onClick={revokeSessions} icon="logout">{tr('إنهاء جميع الجلسات', 'Revoke all sessions')}</Button>
        </>
      }>
        <Field label={tr('السبب', 'Reason')} required><Textarea value={revokeReason} onChange={(e) => setRevokeReason(e.target.value)} /></Field>
        {loadingSessions ? <Loading /> : (
          <DataTable<UserSession>
            rows={sessions?.items ?? []}
            rowKey={(r) => r.id}
            columns={[
              { key: 'ip', header: tr('عنوان IP', 'IP address'), render: (r) => <span dir="ltr">{r.ip}</span> },
              { key: 'agent', header: tr('الجهاز', 'Device'), render: (r) => r.userAgent },
              { key: 'created', header: tr('البداية', 'Created'), render: (r) => <DateText value={r.createdAt} time /> },
              { key: 'expires', header: tr('الانتهاء', 'Expires'), render: (r) => <DateText value={r.expiresAt} time /> },
            ]}
            empty={<EmptyState title={tr('لا توجد جلسات', 'No sessions')} />}
          />
        )}
        <ErrorNote error={ferr} />
      </Modal>

      <Modal open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} title={tr('حذف المستخدم', 'Delete user')} footer={
        <>
          <Button variant="ghost" onClick={() => setDeleteTarget(null)}>{tr('إلغاء', 'Cancel')}</Button>
          <Button variant="danger" loading={busy} onClick={deleteUser} icon="trash">{tr('حذف', 'Delete')}</Button>
        </>
      }>
        <p className="muted" style={{ marginTop: 0 }}>
          {tr('سيتم حذف المستخدم (حذف ناعم) وإنهاء جلساته. يمكن استعادته لاحقًا من عرض المحذوفين.', 'The user will be soft-deleted and signed out. They can be restored later from deleted users.')}
        </p>
        <Field label={tr('السبب', 'Reason')} required><Textarea value={deleteReason} onChange={(e) => setDeleteReason(e.target.value)} /></Field>
        <ErrorNote error={ferr} />
      </Modal>

      <Modal open={Boolean(restoreTarget)} onClose={() => setRestoreTarget(null)} title={tr('استعادة المستخدم', 'Restore user')} footer={
        <>
          <Button variant="ghost" onClick={() => setRestoreTarget(null)}>{tr('إلغاء', 'Cancel')}</Button>
          <Button loading={busy} onClick={restoreUser} icon="refresh">{tr('استعادة', 'Restore')}</Button>
        </>
      }>
        <Field label={tr('السبب', 'Reason')} required><Textarea value={restoreReason} onChange={(e) => setRestoreReason(e.target.value)} /></Field>
        <ErrorNote error={ferr} />
      </Modal>

      <Modal open={Boolean(createdInvite)} onClose={() => setCreatedInvite(null)} title={tr('دعوة المستخدم', 'User invitation')} footer={
        <Button onClick={() => setCreatedInvite(null)}>{tr('تم', 'Done')}</Button>
      }>
        <div className="alert warn" style={{ marginBottom: 12 }}>
          {tr('أرسل هذا الرابط إلى المستخدم ليضع كلمة المرور بنفسه. سيظهر مرة واحدة فقط.', 'Send this link to the user so they can set their own password. It is shown only once.')}
        </div>
        {createdInvite ? (
          <Field label={tr('رابط الدعوة', 'Invite link')} hint={<>{tr('ينتهي في', 'Expires at')} <DateText value={createdInvite.expiresAt} time /></>}>
            <Input dir="ltr" readOnly value={`${typeof window === 'undefined' ? '' : window.location.origin}/reset-password?token=${encodeURIComponent(createdInvite.token)}`} />
          </Field>
        ) : null}
      </Modal>
    </>
  );
}

/* ---------------- roles ---------------- */

function RolesTab() {
  const { tr, lang } = useApp();
  const toast = useToast();
  const roles = useApi<Role[]>('roles');
  const perms = useApi<Perm[]>('permissions');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Role | null>(null);
  const [form, setForm] = useState({ code: '', nameAr: '', nameEn: '', permissionCodes: [] as string[] });
  const [busy, setBusy] = useState(false);
  const [ferr, setFerr] = useState<string | null>(null);

  useEffect(() => {
    if (creating && !editing) setForm({ code: '', nameAr: '', nameEn: '', permissionCodes: [] });
    if (editing) setForm({ code: editing.code, nameAr: editing.nameAr, nameEn: editing.nameEn, permissionCodes: editing.permissionCodes });
  }, [creating, editing]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setFerr(null);
    try {
      if (editing) {
        await patch(`roles/${editing.id}`, { nameAr: form.nameAr, nameEn: form.nameEn, permissionCodes: form.permissionCodes });
      } else {
        await post('roles', form);
      }
      toast.success(tr('تم حفظ الدور', 'Role saved'));
      setCreating(false); setEditing(null);
      roles.reload();
    } catch (err) { setFerr((err as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <>
      <div className="page-actions" style={{ marginBottom: 12, justifyContent: 'flex-end' }}>
        <Button icon="plus" onClick={() => { setEditing(null); setCreating(true); }}>{tr('دور جديد', 'New role')}</Button>
      </div>
      <Card>
        <ErrorNote error={roles.error} />
        {roles.loading && !roles.data ? <Loading /> : null}
        {roles.data ? (
          <DataTable<Role>
            rows={roles.data}
            rowKey={(r) => r.id}
            columns={[
              { key: 'code', header: tr('الكود', 'Code'), render: (r) => <span className="tree-code">{r.code}</span> },
              { key: 'name', header: tr('الاسم', 'Name'), render: (r) => (lang === 'ar' ? r.nameAr : r.nameEn) },
              { key: 'users', header: tr('مستخدمون', 'Users'), align: 'end', render: (r) => r.userCount },
              { key: 'perms', header: tr('صلاحيات', 'Permissions'), align: 'end', render: (r) => r.permissionCodes.length },
              { key: 'system', header: tr('نظام', 'System'), align: 'center', render: (r) => (r.isSystem ? '✓' : '—') },
              {
                key: 'actions',
                header: '',
                align: 'end',
                width: '1%',
                render: (r) => <IconButton icon="edit" title={tr('تعديل', 'Edit')} onClick={() => { setEditing(r); setCreating(true); }} />,
              },
            ]}
            empty={<EmptyState title={tr('لا توجد أدوار', 'No roles')} />}
          />
        ) : null}
      </Card>

      <Modal open={creating} onClose={() => { setCreating(false); setEditing(null); }} title={editing ? tr('تعديل دور', 'Edit role') : tr('دور جديد', 'New role')} size="xl" footer={
        <>
          <Button variant="ghost" onClick={() => { setCreating(false); setEditing(null); }}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" form="r-form" loading={busy} icon="save">{tr('حفظ', 'Save')}</Button>
        </>
      }>
        <form id="r-form" onSubmit={submit}>
          <div className="form-grid">
            {!editing ? (
              <Field label={tr('الكود', 'Code')} required className="col-4"><Input value={form.code} required disabled={Boolean(editing)} onChange={(e) => setForm({ ...form, code: e.target.value })} dir="ltr" /></Field>
            ) : null}
            <Field label={tr('الاسم بالعربية', 'Arabic name')} required className="col-4"><Input value={form.nameAr} required onChange={(e) => setForm({ ...form, nameAr: e.target.value })} /></Field>
            <Field label={tr('الاسم بالإنجليزية', 'English name')} required className="col-4"><Input value={form.nameEn} required onChange={(e) => setForm({ ...form, nameEn: e.target.value })} /></Field>
            <Field label={tr('الصلاحيات', 'Permissions')} className="col-12">
              <div style={{ maxHeight: 320, overflowY: 'auto', border: '1px solid var(--line)', borderRadius: 8, padding: 8 }}>
                {(perms.data ?? []).map((p) => (
                  <label key={p.id} className="check" style={{ display: 'flex', padding: '4px 2px' }}>
                    <input type="checkbox" checked={form.permissionCodes.includes(p.code)} onChange={(e) => {
                      const n = new Set(form.permissionCodes);
                      if (e.target.checked) n.add(p.code); else n.delete(p.code);
                      setForm({ ...form, permissionCodes: [...n] });
                    }} />
                    <span style={{ marginInlineStart: 6 }}>{p.code}</span>
                    <span className="muted" style={{ marginInlineStart: 8, fontSize: 12 }}>{p.description}</span>
                  </label>
                ))}
              </div>
            </Field>
          </div>
          <ErrorNote error={ferr} />
        </form>
      </Modal>
    </>
  );
}

/* ---------------- settings ---------------- */

function SettingsTab() {
  const { tr, lang } = useApp();
  const toast = useToast();
  const { data, error, loading, reload } = useApi<Setting[]>('settings');
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [ferr, setFerr] = useState<string | null>(null);

  // Company identity and VAT live in their own tab, so they are hidden here to avoid duplicate editors.
  const visible = useMemo(
    () => (data ?? []).filter((s) => !s.key.startsWith('company.') && !s.key.startsWith('vat.')),
    [data],
  );

  useEffect(() => {
    const m: Record<string, string> = {};
    (data ?? []).forEach((s) => { m[s.key] = typeof s.value === 'string' ? s.value : JSON.stringify(s.value); });
    setEdits(m);
  }, [data]);

  async function save() {
    setBusy(true); setFerr(null);
    try {
      const settings = visible.map((s) => {
        let v: unknown = edits[s.key] ?? '';
        try { v = JSON.parse(String(v)); } catch { v = edits[s.key] ?? ''; }
        return { key: s.key, value: v };
      });
      await put('settings', { settings });
      toast.success(tr('تم حفظ الإعدادات', 'Settings saved'));
      reload();
    } catch (err) { setFerr((err as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <Card>
      <ErrorNote error={error} />
      {loading && !data ? <Loading /> : null}
      {data ? (
        <>
          <div className="form-grid" style={{ padding: 16 }}>
            {visible.map((s) => (
              <Field key={s.key} label={s.key} className="col-6">
                {s.key === 'inventory.valuationMethod' ? (
                  <Select value={edits[s.key] ?? 'WEIGHTED_AVERAGE'} onChange={(e) => setEdits({ ...edits, [s.key]: e.target.value })}>
                    <option value="WEIGHTED_AVERAGE">{tr('متوسط مرجح', 'Weighted average')}</option>
                    <option value="FIFO">{tr('أول ما يدخل أول ما يخرج (FIFO)', 'First in, first out (FIFO)')}</option>
                  </Select>
                ) : s.key === 'sales.discountApprovalThreshold' ? (
                  <Input type="number" min="0" max="1" step="0.01" value={edits[s.key] ?? '0.05'} onChange={(e) => setEdits({ ...edits, [s.key]: e.target.value })} dir="ltr" />
                ) : (
                  <Input value={edits[s.key] ?? ''} onChange={(e) => setEdits({ ...edits, [s.key]: e.target.value })} dir="ltr" />
                )}
              </Field>
            ))}
          </div>
          <div style={{ padding: 16 }}>
            <ErrorNote error={ferr} />
            <Button loading={busy} onClick={save} icon="save">{tr('حفظ', 'Save')}</Button>
          </div>
        </>
      ) : null}
    </Card>
  );
}

/* ---------------- periods ---------------- */

function PeriodsTab() {
  const { tr, lang } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, error, loading, reload } = useApi<Period[]>('fiscal-periods');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: '', startDate: '', endDate: '' });
  const [busy, setBusy] = useState(false);
  const [ferr, setFerr] = useState<string | null>(null);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setFerr(null);
    try {
      await post('fiscal-periods', form);
      toast.success(tr('تم إنشاء الفترة', 'Period created'));
      setCreating(false);
      reload();
    } catch (err) { setFerr((err as Error).message); }
    finally { setBusy(false); }
  }

  async function closePeriod(id: string) {
    const ok = await confirm({
      title: tr('إغلاق الفترة المالية', 'Close fiscal period'),
      message: tr('لن يمكن ترحيل قيود جديدة على هذه الفترة. تأكد من مراجعة الأرصدة أولًا.', 'No new journals can be posted to this period. Review the balances first.'),
      confirmLabel: tr('إغلاق', 'Close'),
      danger: true,
    });
    if (!ok) return;
    setBusy(true); setFerr(null);
    try {
      await post(`fiscal-periods/${id}/close`, {});
      toast.success(tr('تم إغلاق الفترة', 'Period closed'));
      reload();
    } catch (err) { setFerr((err as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <>
      <div className="page-actions" style={{ marginBottom: 12, justifyContent: 'flex-end' }}>
        <Button icon="plus" onClick={() => setCreating(true)}>{tr('فترة جديدة', 'New period')}</Button>
      </div>
      <Card>
        <ErrorNote error={error} />
        {loading && !data ? <Loading /> : null}
        {data ? (
          <DataTable<Period>
            rows={data}
            rowKey={(r) => r.id}
            columns={[
              { key: 'name', header: tr('الاسم', 'Name'), render: (r) => r.name },
              { key: 'start', header: tr('البداية', 'Start'), render: (r) => <DateText value={r.startDate} /> },
              { key: 'end', header: tr('النهاية', 'End'), render: (r) => <DateText value={r.endDate} /> },
              { key: 'status', header: tr('الحالة', 'Status'), render: (r) => (r.status === 'OPEN' ? <Badge tone="ok">{tr('مفتوحة', 'Open')}</Badge> : <Badge tone="muted">{tr('مغلقة', 'Closed')}</Badge>) },
              { key: 'entries', header: tr('قيود', 'Entries'), align: 'end', render: (r) => r._count?.entries ?? 0 },
              {
                key: 'actions',
                header: '',
                align: 'end',
                width: '1%',
                render: (r) => (r.status === 'OPEN' ? <Button size="sm" variant="danger" onClick={() => closePeriod(r.id)}>{tr('إغلاق', 'Close')}</Button> : null),
              },
            ]}
            empty={<EmptyState title={tr('لا توجد فترات', 'No periods')} />}
          />
        ) : null}
      </Card>
      <ErrorNote error={ferr} />

      <Modal open={creating} onClose={() => setCreating(false)} title={tr('فترة مالية جديدة', 'New fiscal period')} footer={
        <>
          <Button variant="ghost" onClick={() => setCreating(false)}>{tr('إلغاء', 'Cancel')}</Button>
          <Button type="submit" form="p-form" loading={busy} icon="save">{tr('حفظ', 'Save')}</Button>
        </>
      }>
        <form id="p-form" onSubmit={create}>
          <div className="form-grid">
            <Field label={tr('الاسم', 'Name')} required className="col-12"><Input value={form.name} required onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label={tr('البداية', 'Start')} required className="col-6"><Input type="date" dir="ltr" value={form.startDate} required onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></Field>
            <Field label={tr('النهاية', 'End')} required className="col-6"><Input type="date" dir="ltr" value={form.endDate} required onChange={(e) => setForm({ ...form, endDate: e.target.value })} /></Field>
          </div>
          <ErrorNote error={ferr} />
        </form>
      </Modal>
    </>
  );
}

/* ---------------- audit ---------------- */

function AuditTab() {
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
