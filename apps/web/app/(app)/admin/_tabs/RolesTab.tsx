'use client';

import React, { useEffect, useState } from 'react';
import { useApp, useToast } from '@/components/Providers';
import { Button, Card, DataTable, EmptyState, ErrorNote, Field, IconButton, Input, Loading, Modal } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { post, patch } from '@/lib/api';
import type { Role, Perm } from './types';

/* ---------------- roles ---------------- */

export function RolesTab() {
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
