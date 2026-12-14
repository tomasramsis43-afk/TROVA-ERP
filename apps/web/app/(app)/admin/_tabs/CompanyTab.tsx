'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useApp, useToast } from '@/components/Providers';
import { Button, Card, Check, ErrorNote, Field, Input, Loading } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { get, put } from '@/lib/api';
import type { Setting } from './types';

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

export function CompanyTab() {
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
