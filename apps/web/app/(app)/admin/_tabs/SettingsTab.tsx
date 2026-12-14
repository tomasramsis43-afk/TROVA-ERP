'use client';

import { useEffect, useMemo, useState } from 'react';
import { useApp, useToast } from '@/components/Providers';
import { Button, Card, ErrorNote, Field, Input, Loading, Select } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { put } from '@/lib/api';
import type { Setting } from './types';

/* ---------------- settings ---------------- */

export function SettingsTab() {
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
