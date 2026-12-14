'use client';

import { useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { useApp } from '@/components/Providers';
import { Button, Field, Input } from '@/components/ui';

/** The token comes from the one-time link created by an administrator (or by forgot-password). */
export default function ResetPasswordPage() {
  const { tr, lang, toggleLang } = useApp();
  const router = useRouter();
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const match = /[?&]token=([^&]+)/.exec(window.location.search);
    setToken(match ? decodeURIComponent(match[1]) : '');
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) {
      setError(tr('كلمتا المرور غير متطابقتين', 'Passwords do not match'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword: password }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(body?.message ?? tr('تعذر إعادة تعيين كلمة المرور', 'Could not reset the password'));
        return;
      }
      setDone(true);
    } catch {
      setError(tr('تعذر الاتصال بالخادم', 'Could not reach the server'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-art">
        <div className="login-feats">
          <div className="login-feat">
            <Icon name="shield" />
            <span>{tr('كلمة المرور تخزن مشفرة ولا يمكن لأحد قراءتها', 'Passwords are hashed and never readable')}</span>
          </div>
        </div>
      </div>
      <div className="login-form-wrap">
        <form className="login-card" onSubmit={submit}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22 }}>
            <div className="brand-mark" style={{ background: 'var(--primary-soft)', color: 'var(--primary)', boxShadow: 'none' }}>
              <Icon name="key" size={20} />
            </div>
            <button type="button" className="btn ghost sm" onClick={toggleLang}>
              <Icon name="globe" size={14} />
              {lang === 'ar' ? 'English' : 'العربية'}
            </button>
          </div>
          <h2>{tr('إعادة تعيين كلمة المرور', 'Reset password')}</h2>
          <div className="sub">{tr('اختر كلمة مرور جديدة لحسابك', 'Choose a new password for your account')}</div>

          {!token && !done ? (
            <div className="alert error" style={{ marginBottom: 14 }}>
              {tr('الرابط غير كامل؛ افتح رابط إعادة التعيين المرسل لك من المدير.', 'The link is incomplete; open the reset link sent to you by the administrator.')}
            </div>
          ) : null}

          {done ? (
            <>
              <div className="alert ok" style={{ marginBottom: 14 }}>
                {tr('تم تحديث كلمة المرور. يمكنك تسجيل الدخول الآن.', 'Password updated. You can sign in now.')}
              </div>
              <Button type="button" block size="lg" onClick={() => router.replace('/login')}>
                {tr('العودة لتسجيل الدخول', 'Back to sign in')}
              </Button>
            </>
          ) : (
            <>
              <Field label={tr('كلمة المرور الجديدة', 'New password')} hint={tr('8 أحرف على الأقل، تحتوي على حرف ورقم', 'At least 8 characters, with a letter and a digit')}>
                <Input type="password" required minLength={8} pattern="(?=.*[A-Za-z])(?=.*\d).{8,}" autoComplete="new-password" dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} />
              </Field>
              <Field label={tr('تأكيد كلمة المرور', 'Confirm password')}>
                <Input type="password" required minLength={8} autoComplete="new-password" dir="ltr" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
              </Field>
              {error ? (
                <div className="alert error" style={{ marginBottom: 14 }}>
                  <Icon name="alert" size={16} />
                  <span>{error}</span>
                </div>
              ) : null}
              <Button type="submit" block size="lg" loading={busy} disabled={!token}>
                {tr('حفظ كلمة المرور', 'Save password')}
              </Button>
              <div className="login-foot">
                <a href="/login">{tr('العودة لتسجيل الدخول', 'Back to sign in')}</a>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
