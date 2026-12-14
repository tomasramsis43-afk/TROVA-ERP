'use client';

import React, { useEffect, useState } from 'react';
import { useApp, useConfirm, useToast } from '@/components/Providers';
import { Badge, Button, Card, Check, DataTable, DateText, EmptyState, ErrorNote, Field, IconButton, Input, Loading, Modal, Pagination, Select, Textarea } from '@/components/ui';
import { useApi, useOptions, usePaged } from '@/lib/hooks';
import { api, get, post, patch } from '@/lib/api';
import { queryString } from '@/lib/format';
import type { User, UserDetail, UserSession, SessionList, ResetResult, Role } from './types';

/* ---------------- users ---------------- */

export function UsersTab() {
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
