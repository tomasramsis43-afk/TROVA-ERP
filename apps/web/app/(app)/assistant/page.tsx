'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '@/components/Providers';
import { Button, Card, ErrorNote, PageHeader, Textarea } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { post } from '@/lib/api';

interface Turn { role: 'user' | 'assistant'; content: string; tools?: string[] }

export default function AssistantPage() {
  const { tr } = useApp();
  const cfg = useApi<{ configured: boolean; provider: string; tools: string[] }>('assistant/config');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [turns, busy]);

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    const content = text.trim();
    if (!content || busy) return;
    const next: Turn[] = [...turns, { role: 'user', content }];
    setTurns(next);
    setText('');
    setError('');
    setBusy(true);
    try {
      const res = await post<{ reply: string; toolsUsed: string[] }>('assistant/chat', {
        messages: next.slice(-20).map((t) => ({ role: t.role, content: t.content })),
      });
      setTurns([...next, { role: 'assistant', content: res.reply, tools: res.toolsUsed }]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const ready = cfg.data?.configured;
  const examples = [
    tr('كام الرصيد المتبقي في الخزنة والبنك؟', 'What is the remaining cash and bank balance?'),
    tr('كام مبيعات النهارده وهذا الشهر؟', 'What are today’s and this month’s sales?'),
    tr('ما الأصناف التي وصلت لحد الطلب؟', 'Which items are at their reorder level?'),
  ];

  return (
    <>
      <PageHeader
        title={tr('المساعد الذكي', 'AI assistant')}
        sub={tr('يجيب من بيانات البرنامج الحقيقية وبحدود صلاحياتك فقط. للقراءة فقط.', 'Answers from your real data, within your permissions only. Read-only.')}
      />
      <ErrorNote error={cfg.error || error} />
      {cfg.data && !ready ? (
        <div className="alert error" style={{ marginBottom: 12 }}>{tr('المساعد غير مهيأ: أضف GEMINI_API_KEY في إعدادات الخادم.', 'The assistant is not configured: set GEMINI_API_KEY on the server.')}</div>
      ) : null}
      <Card>
        <div style={{ padding: 16, minHeight: 280, maxHeight: '55vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }} aria-live="polite">
          {turns.length === 0 ? (
            <div>
              <div className="muted" style={{ marginBottom: 8 }}>{tr('جرّب سؤالًا مثل:', 'Try a question like:')}</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {examples.map((q) => <Button key={q} variant="ghost" size="sm" disabled={!ready || busy} onClick={() => setText(q)}>{q}</Button>)}
              </div>
            </div>
          ) : null}
          {turns.map((t, i) => (
            <div key={i} style={{ alignSelf: t.role === 'user' ? 'flex-start' : 'flex-end', maxInlineSize: '85%' }}>
              <div style={{ padding: '10px 14px', borderRadius: 14, whiteSpace: 'pre-wrap', background: t.role === 'user' ? 'var(--primary-fill)' : 'var(--bg-soft)', color: t.role === 'user' ? '#fff' : 'var(--text)' }}>{t.content}</div>
              {t.tools?.length ? <div className="muted text-sm" style={{ marginTop: 4 }}>{tr('اعتمد على:', 'Used:')} {Array.from(new Set(t.tools)).join('، ')}</div> : null}
            </div>
          ))}
          {busy ? <div className="muted">{tr('جارٍ التفكير…', 'Thinking…')}</div> : null}
          <div ref={endRef} />
        </div>
        <form onSubmit={send} style={{ padding: 12, display: 'flex', gap: 8, alignItems: 'flex-end', borderBlockStart: '1px solid var(--line)' }}>
          <div style={{ flex: 1 }}>
            <Textarea
              rows={2}
              maxLength={4000}
              value={text}
              disabled={!ready}
              placeholder={tr('اكتب سؤالك…', 'Type your question…')}
              aria-label={tr('سؤالك', 'Your question')}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) send(e); }}
            />
          </div>
          <Button type="submit" icon="send" loading={busy} disabled={!ready || !text.trim()}>{tr('إرسال', 'Send')}</Button>
        </form>
      </Card>
      <div className="muted text-sm" style={{ marginTop: 10 }}>
        {tr('تنبيه: أسئلتك ونتائج البيانات التي يحتاجها الرد تُرسل إلى Google Gemini لمعالجتها. لا تكتب كلمات مرور أو بيانات لا تريد مشاركتها.', 'Notice: your questions and the data needed for an answer are sent to Google Gemini for processing. Do not type passwords or anything you do not want shared.')}
      </div>
    </>
  );
}
