'use client';

import React, { useState } from 'react';
import { useApp, useToast } from '@/components/Providers';
import { Alert, Button, ErrorNote, Field, IconButton, Input, Modal } from '@/components/ui';
import { post, put } from '@/lib/api';
import { FilterModel } from './shared';

interface StageDraft { nameAr: string; nameEn: string; intervalMonths: string; productId: string | null }

/** Creates a filter model or edits its name and the change interval of each stage. */
export function FilterModelEditor({ model, onClose, onSaved }: { model?: FilterModel; onClose: () => void; onSaved: () => void }) {
  const { tr } = useApp();
  const toast = useToast();
  const [nameAr, setNameAr] = useState(model?.nameAr ?? '');
  const [nameEn, setNameEn] = useState(model?.nameEn ?? '');
  const [stages, setStages] = useState<StageDraft[]>(
    () => model?.stages.map((s) => ({ nameAr: s.nameAr, nameEn: s.nameEn ?? '', intervalMonths: String(s.intervalMonths), productId: s.productId ?? null }))
      ?? [{ nameAr: '', nameEn: '', intervalMonths: '3', productId: null }],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const update = (i: number, p: Partial<StageDraft>) => setStages((ss) => ss.map((s, j) => (j === i ? { ...s, ...p } : s)));

  const save = async (isActive?: boolean) => {
    if (!nameAr.trim()) return setError(tr('اكتب اسم الموديل', 'Enter the model name'));
    const bad = stages.findIndex((s) => !s.nameAr.trim() || !/^\d+$/.test(s.intervalMonths) || +s.intervalMonths < 1 || +s.intervalMonths > 120);
    if (bad >= 0) return setError(tr(`راجع المرحلة ${bad + 1}: الاسم مطلوب وعدد الشهور من 1 إلى 120`, `Check stage ${bad + 1}: a name and 1 to 120 months are required`));
    setBusy(true);
    setError(null);
    const body = {
      nameAr: nameAr.trim(),
      nameEn: nameEn.trim() || undefined,
      ...(isActive !== undefined ? { isActive } : {}),
      stages: stages.map((s) => ({ nameAr: s.nameAr.trim(), nameEn: s.nameEn.trim() || undefined, intervalMonths: Number(s.intervalMonths), productId: s.productId ?? undefined })),
    };
    try {
      if (model) await put(`filters/models/${model.id}`, body);
      else await post('filters/models', body);
      toast.success(tr('تم حفظ الموديل', 'Model saved'));
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      title={model ? tr('تعديل موديل الفلتر', 'Edit filter model') : tr('موديل فلتر جديد', 'New filter model')}
      subtitle={tr('حدد كل شمعة بتتغير كل كام شهر. التعديل ينطبق على كل الفلاتر المركبة من هذا الموديل.', 'Set how many months each cartridge lasts. Changes apply to every installed filter of this model.')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>{tr('إلغاء', 'Cancel')}</Button>
          {model ? (
            <Button variant={model.isActive ? 'danger-ghost' : 'soft'} onClick={() => void save(!model.isActive)} disabled={busy}>
              {model.isActive ? tr('إيقاف الموديل', 'Deactivate model') : tr('تفعيل الموديل', 'Activate model')}
            </Button>
          ) : null}
          <Button icon="check" onClick={() => void save()} loading={busy}>{tr('حفظ', 'Save')}</Button>
        </>
      }
    >
      <ErrorNote error={error} />
      <div className="form-grid">
        <Field className="col-6" label={tr('اسم الموديل', 'Model name')}><Input value={nameAr} maxLength={80} onChange={(e) => setNameAr(e.target.value)} required /></Field>
        <Field className="col-6" label={tr('الاسم بالإنجليزية (اختياري)', 'English name (optional)')}><Input value={nameEn} maxLength={80} onChange={(e) => setNameEn(e.target.value)} /></Field>
      </div>
      <ol className="stage-editor">
        {stages.map((s, i) => (
          <li key={i} className="stage-editor-row">
            <span className="stage-no" aria-hidden>{i + 1}</span>
            <Field className="stage-editor-name" label={tr(`اسم الشمعة ${i + 1}`, `Cartridge ${i + 1} name`)}>
              <Input value={s.nameAr} maxLength={80} onChange={(e) => update(i, { nameAr: e.target.value })} required />
            </Field>
            <Field className="stage-editor-months" label={tr('تتغير كل (شهر)', 'Change every (months)')}>
              <Input type="number" inputMode="numeric" min={1} max={120} value={s.intervalMonths} onChange={(e) => update(i, { intervalMonths: e.target.value })} required />
            </Field>
            <IconButton icon="trash" title={tr('حذف المرحلة', 'Remove stage')} danger disabled={stages.length === 1} onClick={() => setStages((ss) => ss.filter((_, j) => j !== i))} />
          </li>
        ))}
      </ol>
      <Button variant="soft" icon="plus" onClick={() => setStages((ss) => [...ss, { nameAr: '', nameEn: '', intervalMonths: '6', productId: null }])} disabled={stages.length >= 12}>
        {tr('إضافة مرحلة', 'Add stage')}
      </Button>
      {model ? <Alert tone="info">{tr('حذف مرحلة لا يحذف سجل تغييراتها القديم.', 'Removing a stage keeps its past change records.')}</Alert> : null}
    </Modal>
  );
}
