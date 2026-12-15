'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { del, post, patch } from '@/lib/api';
import { useDebounced, usePaged, Paged } from '@/lib/hooks';
import { withQuery } from '@/lib/format';
import { useApp, useConfirm, useToast } from './Providers';
import { Button, Column, DataTable, ErrorNote, Field, IconButton, Input, Modal, Pagination, Select, Textarea, Check, PageHeader, Card } from './ui';

export interface FieldDef {
  name: string;
  label: string;
  type?: 'text' | 'number' | 'money' | 'date' | 'select' | 'checkbox' | 'textarea' | 'password' | 'email' | 'tel';
  required?: boolean;
  col?: string;
  options?: { value: string; label: string }[];
  placeholder?: string;
  hint?: string;
  defaultValue?: string | boolean;
  disabled?: boolean;
  min?: string;
  step?: string;
  hideInCreate?: boolean;
  hideInEdit?: boolean;
  /** Optional value normaliser before the payload is sent. */
  transform?: (v: unknown) => unknown;
  /** When editing, an emptied field is sent as null so the saved value is cleared. */
  clearable?: boolean;
}

export interface ResourcePageProps<T> {
  title: string;
  sub?: string;
  endpoint: string;
  columns: Column<T>[];
  fields: FieldDef[];
  createLabel?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  filters?: { key: string; label: string; options: { value: string; label: string }[] }[];
  extraQuery?: Record<string, string | undefined>;
  rowActions?: (row: T) => React.ReactNode;
  onRowClick?: (row: T) => void;
  canCreate?: boolean;
  canEdit?: boolean;
  /** Shows a delete action. Unused records are deleted; records with history are deactivated. */
  canDelete?: boolean;
  /** Extra explanation shown in the delete confirmation dialog. */
  deleteMessage?: (row: T) => string;
  editLabel?: string;
  toEditValues?: (row: T) => Record<string, unknown>;
  pageSize?: number;
  toolbarExtra?: React.ReactNode;
  createDefaults?: Record<string, unknown>;
  /** Opens the create form when the page loads (used by the global "new" menu). */
  autoCreate?: boolean;
  /** Seeds the list search from a global-search result. */
  initialQuery?: string | null;
  /** Opens the matching row's detail when it appears in the first loaded page. */
  initialDetailId?: string | null;
  emptyTitle?: string;
  emptySub?: string;
  onChanged?: () => void;
  /** Optional detail renderer; when set, clicking a row opens it in a modal. */
  renderDetail?: (row: T, close: () => void, reload: () => void) => React.ReactNode;
  detailTitle?: (row: T) => React.ReactNode;
}

export function ResourcePage<T extends { id: string }>({
  title,
  sub,
  endpoint,
  columns,
  fields,
  createLabel,
  searchable = true,
  searchPlaceholder,
  filters,
  extraQuery,
  rowActions,
  onRowClick,
  canCreate = true,
  canEdit = true,
  canDelete = false,
  deleteMessage,
  editLabel,
  toEditValues,
  pageSize: initialPageSize = 25,
  toolbarExtra,
  createDefaults,
  autoCreate,
  initialQuery,
  initialDetailId,
  emptyTitle,
  emptySub,
  onChanged,
  renderDetail,
  detailTitle,
}: ResourcePageProps<T>) {
  const { tr } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPageSize);
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState('');
  const debounced = useDebounced(draft, 350);
  const [filterValues, setFilterValues] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<T | null>(null);
  const [creating, setCreating] = useState(Boolean(autoCreate));
  const [detail, setDetail] = useState<T | null>(null);

  useEffect(() => {
    if (autoCreate) setCreating(true);
  }, [autoCreate]);

  useEffect(() => {
    if (initialQuery !== null && initialQuery !== undefined) setDraft(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    setQ(debounced.trim());
    setPage(1);
  }, [debounced]);

  const path = useMemo(
    () => withQuery(endpoint, { page, pageSize, ...(searchable ? { q } : {}), ...filterValues, ...extraQuery }),
    [endpoint, page, pageSize, q, filterValues, extraQuery, searchable],
  );
  const { data, error, loading, reload } = usePaged<T>(path);
  const autoOpened = useRef(false);

  useEffect(() => {
    if (!initialDetailId || autoOpened.current || !renderDetail || !data?.items?.length) return;
    const row = data.items.find((item) => item.id === initialDetailId);
    if (row) {
      autoOpened.current = true;
      setDetail(row);
    }
  }, [initialDetailId, data, renderDetail]);

  function refresh() {
    reload();
    onChanged?.();
  }

  async function remove(row: T) {
    const ok = await confirm({
      title: tr('حذف السجل', 'Delete record'),
      message:
        deleteMessage?.(row) ??
        tr(
          'سيتم حذف السجل نهائيًا إن لم يكن مستخدمًا. إذا كانت له حركات مرتبطة فسيتم إيقافه بدلًا من الحذف للحفاظ على السجل المحاسبي.',
          'The record is deleted permanently when unused. If it has linked transactions it is deactivated instead, so the accounting history stays intact.',
        ),
      confirmLabel: tr('حذف', 'Delete'),
      danger: true,
    });
    if (!ok) return;
    setDeletingId(row.id);
    try {
      const res = await del<{ deleted: boolean; deactivated: boolean }>(`${endpoint}/${row.id}`);
      if (res?.deactivated) {
        toast.notify(tr('السجل له حركات مرتبطة، تم إيقافه بدلًا من الحذف', 'The record has history and was deactivated instead of deleted'), 'info');
      } else {
        toast.success(tr('تم حذف السجل', 'Record deleted'));
      }
      refresh();
    } catch (err) {
      toast.failure((err as Error).message);
    } finally {
      setDeletingId(null);
    }
  }

  const allColumns = useMemo(() => {
    if (!rowActions && !canDelete && !canEdit) return columns;
    return [
      ...columns,
      {
        key: '__actions',
        header: '',
        align: 'end' as const,
        width: '1%',
        render: (row: T) => (
          <div className="row-actions" onClick={(e) => e.stopPropagation()}>
            {rowActions?.(row)}
            {canEdit ? <IconButton icon="edit" title={tr('تعديل', 'Edit')} onClick={() => setEditing(row)} /> : null}
            {canDelete ? (
              <IconButton
                icon="trash"
                danger
                title={tr('حذف', 'Delete')}
                disabled={deletingId === row.id}
                onClick={() => remove(row)}
              />
            ) : null}
          </div>
        ),
      },
    ];
  }, [columns, rowActions, canDelete, canEdit, deletingId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <PageHeader title={title} sub={sub}>
        {toolbarExtra}
        {canCreate ? (
          <Button icon="plus" onClick={() => setCreating(true)}>
            {createLabel ?? tr('إضافة جديد', 'New')}
          </Button>
        ) : null}
      </PageHeader>

      <Card>
        <div style={{ padding: '14px 16px 0' }}>
          <div className="toolbar">
            {searchable ? (
              <div className="search-global search" style={{ width: 'auto', flex: '0 1 280px' }}>
                <IconSearch />
                <input
                  value={draft}
                  placeholder={searchPlaceholder ?? tr('بحث…', 'Search…')}
                  onChange={(e) => setDraft(e.target.value)}
                />
              </div>
            ) : null}
            {filters?.map((f) => (
              <Select
                key={f.key}
                value={filterValues[f.key] ?? ''}
                onChange={(e) => {
                  setFilterValues((v) => ({ ...v, [f.key]: e.target.value }));
                  setPage(1);
                }}
                style={{ width: 'auto', minWidth: 150 }}
              >
                <option value="">{f.label}</option>
                {f.options.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </Select>
            ))}
          </div>
        </div>

        <ErrorNote error={error} />
        <DataTable
          columns={allColumns}
          rows={data?.items ?? []}
          rowKey={(r) => r.id}
          loading={loading && !data}
          onRowClick={renderDetail ? (r) => setDetail(r) : onRowClick}
          empty={
            <div className="empty">
              <div className="empty-title">{emptyTitle ?? tr('لا توجد بيانات بعد', 'No records yet')}</div>
              <div className="empty-sub">{emptySub ?? tr('ابدأ بإضافة أول سجل', 'Create your first record')}</div>
            </div>
          }
        />
        {data ? (
          <Pagination
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            onPage={setPage}
            onPageSize={(n) => {
              setPageSize(n);
              setPage(1);
            }}
          />
        ) : null}
      </Card>

      <ResourceForm
        open={creating || Boolean(editing)}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
        endpoint={endpoint}
        fields={fields}
        title={editing ? (editLabel ?? tr(`تعديل ${title}`, `Edit ${title}`)) : (createLabel ?? tr(`إضافة ${title}`, `New ${title}`))}
        initial={editing ? (toEditValues ? toEditValues(editing) : (editing as unknown as Record<string, unknown>)) : { ...createDefaults }}
        mode={editing ? 'edit' : 'create'}
        id={editing?.id}
        onSaved={() => {
          setCreating(false);
          setEditing(null);
          refresh();
          toast.success(tr('تم الحفظ بنجاح', 'Saved successfully'));
        }}
      />

      {renderDetail && detail ? (
        <Modal
          open
          onClose={() => setDetail(null)}
          title={detailTitle ? detailTitle(detail) : title}
          size="xl"
          footer={canEdit ? (
            <Button variant="soft" icon="edit" onClick={() => { const row = detail; setDetail(null); setEditing(row); }}>{tr('تعديل', 'Edit')}</Button>
          ) : undefined}
        >
          {renderDetail(detail, () => setDetail(null), refresh)}
        </Modal>
      ) : null}
    </>
  );
}

function IconSearch() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

export function ResourceForm({
  open,
  onClose,
  endpoint,
  fields,
  title,
  initial,
  mode,
  id,
  onSaved,
  extraBody,
  submitLabel,
}: {
  open: boolean;
  onClose: () => void;
  endpoint: string;
  fields: FieldDef[];
  title: string;
  initial: Record<string, unknown>;
  mode: 'create' | 'edit';
  id?: string;
  onSaved: () => void;
  extraBody?: React.ReactNode;
  submitLabel?: string;
}) {
  const { tr } = useApp();
  const toast = useToast();
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const initialRef = useRef(initial);
  initialRef.current = initial;
  const fieldsRef = useRef(fields);
  fieldsRef.current = fields;

  // Reset only when the dialog opens, never on a parent re-render.
  useEffect(() => {
    if (!open) return;
    const next: Record<string, unknown> = {};
    for (const f of fieldsRef.current) {
      const raw = initialRef.current[f.name];
      let value: unknown = raw === null || raw === undefined ? (f.defaultValue ?? (f.type === 'checkbox' ? false : '')) : raw;
      if (f.type === 'date' && typeof value === 'string' && value.length > 10) value = value.slice(0, 10);
      next[f.name] = value;
    }
    setValues(next);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const visible = fields.filter((f) => (mode === 'create' ? !f.hideInCreate : !f.hideInEdit));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {};
      for (const f of visible) {
        let v = values[f.name];
        if (f.transform) v = f.transform(v);
        if (v === '' || v === undefined || v === null) {
          if (f.clearable && mode === 'edit') payload[f.name] = null;
          continue;
        }
        payload[f.name] = v;
      }
      if (mode === 'create') await post(endpoint, payload);
      else await patch(`${endpoint}/${id}`, payload);
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} type="button">
            {tr('إلغاء', 'Cancel')}
          </Button>
          <Button type="submit" form="resource-form" loading={busy} icon="save">
            {submitLabel ?? tr('حفظ', 'Save')}
          </Button>
        </>
      }
    >
      <form id="resource-form" onSubmit={submit}>
        <div className="form-grid">
          {visible.map((f) => (
            <Field key={f.name} label={f.label} required={f.required} hint={f.hint} className={f.col ?? 'col-4'}>
              {f.type === 'select' ? (
                <Select
                  value={String(values[f.name] ?? '')}
                  required={f.required}
                  disabled={f.disabled}
                  onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
                >
                  <option value="">—</option>
                  {f.options?.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </Select>
              ) : f.type === 'textarea' ? (
                <Textarea
                  value={String(values[f.name] ?? '')}
                  required={f.required}
                  disabled={f.disabled}
                  placeholder={f.placeholder}
                  onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
                />
              ) : f.type === 'checkbox' ? (
                <div style={{ height: 38, display: 'flex', alignItems: 'center' }}>
                  <Check
                    checked={Boolean(values[f.name])}
                    disabled={f.disabled}
                    label={f.placeholder ?? tr('نعم', 'Yes')}
                    onChange={(checked) => setValues((v) => ({ ...v, [f.name]: checked }))}
                  />
                </div>
              ) : (
                <Input
                  type={f.type === 'money' || f.type === 'number' ? 'number' : f.type ?? 'text'}
                  step={f.step ?? (f.type === 'money' ? '0.01' : undefined)}
                  min={f.min ?? (f.type === 'money' || f.type === 'number' ? '0' : undefined)}
                  dir={f.type === 'money' || f.type === 'number' || f.type === 'date' ? 'ltr' : undefined}
                  value={String(values[f.name] ?? '')}
                  required={f.required}
                  disabled={f.disabled}
                  placeholder={f.placeholder}
                  onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
                />
              )}
            </Field>
          ))}
          {extraBody}
        </div>
        {error ? <div className="mt-16"><ErrorNote error={error} /></div> : null}
      </form>
    </Modal>
  );
}
