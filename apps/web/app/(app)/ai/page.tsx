'use client';

import React, { useState } from 'react';
import { useApp, useToast } from '@/components/Providers';
import { Button, Card, CardHead, EmptyState, ErrorNote, Field, Input, Loading, PageHeader } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { post } from '@/lib/api';

export default function AiPage() {
  const { tr } = useApp();
  const toast = useToast();
  const cfg = useApi<{ configured: boolean; provider: string }>('ai/config');
  const [image, setImage] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState('');

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => setImage(String(reader.result).split(',')[1] ?? '');
    reader.readAsDataURL(f);
  }

  async function run() {
    if (!image) {
      setError(tr('اختر صورة أولًا.', 'Choose an image first.'));
      return;
    }
    setError('');
    setBusy(true);
    try {
      const res = await post<any>('ai/ocr-invoice', { image });
      setResult(res);
      toast.success(tr('تم استخراج النص', 'Text extracted'));
    } catch (e) { setError((e as Error).message); toast.failure((e as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <>
      <PageHeader title={tr('الذكاء الاصطناعي / OCR', 'AI / OCR')} sub={tr('قراءة فواتير المورّدين (Google Vision)', 'Read supplier invoices (Google Vision)')} />
      <Card style={{ marginBottom: 16 }}>
        <div style={{ padding: 16, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <input type="file" accept="image/*" onChange={onFile} />
          <Button loading={busy} disabled={!image || !cfg.data?.configured} onClick={run}>{tr('استخراج', 'Extract')}</Button>
          {!cfg.data?.configured ? <span className="muted">{tr('OCR غير مهيأ (أضف GOOGLE_VISION_API_KEY)', 'OCR not configured (add GOOGLE_VISION_API_KEY)')}</span> : !image ? <span className="muted">{tr('اختر صورة فاتورة قبل الاستخراج.', 'Choose an invoice image before extracting.')}</span> : null}
        </div>
      </Card>
      <ErrorNote error={cfg.error || error} />
      {!result ? (
        <EmptyState title={tr('لا توجد نتيجة بعد', 'No result yet')} sub={tr('ارفع صورة فاتورة لاستخراج البيانات', 'Upload an invoice image to extract its data')} />
      ) : null}
      {result ? (
        <Card>
          <CardHead title={tr('النتيجة', 'Result')} />
          <div style={{ padding: 16 }}>
            <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, maxHeight: 300, overflow: 'auto' }}>{result.text}</pre>
            {result.parsed ? (
              <div style={{ marginTop: 12 }}>
                <div>{tr('رقم الفاتورة', 'Invoice #')}: {result.parsed.invoiceNumber ?? '—'}</div>
                <div>{tr('التاريخ', 'Date')}: {result.parsed.date ?? '—'}</div>
                <div>{tr('الإجمالي', 'Total')}: {result.parsed.total ?? '—'}</div>
                {result.parsed.lines?.length ? (
                  <ul>{result.parsed.lines.map((l: any, i: number) => <li key={i}>{l.name} × {l.qty} @ {l.price}</li>)}</ul>
                ) : null}
              </div>
            ) : null}
          </div>
        </Card>
      ) : null}
    </>
  );
}