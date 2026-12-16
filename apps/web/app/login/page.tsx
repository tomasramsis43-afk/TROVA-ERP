'use client';

import { useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { useApp } from '@/components/Providers';
import { Button, Field, Input } from '@/components/ui';
import { FilterColumn } from '@/components/login/FilterColumn';
import { ParticleField } from '@/components/login/ParticleField';
import { TrovaMark } from '@/components/TrovaMark';

export default function LoginPage() {
  const { tr, lang, toggleLang } = useApp();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);

  // Pre-warm the sleeping API container (Render free tier) while the user types credentials.
  useEffect(() => {
    fetch('/api/proxy/health', { cache: 'no-store' }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!busy) { setSlow(false); return; }
    const timer = window.setTimeout(() => setSlow(true), 3000);
    return () => window.clearTimeout(timer);
  }, [busy]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (res.ok) {
        const meRes = await fetch('/api/auth/me', { credentials: 'include' }).catch(() => null);
        const me = meRes && meRes.ok ? await meRes.json().catch(() => null) : null;
        const perms: string[] = me?.permissions ?? [];
        router.replace(perms.includes('portal:view') ? '/portal' : '/dashboard');
      } else {
        const body = await res.json().catch(() => null);
        setError(body?.message ?? tr('بيانات الدخول غير صحيحة', 'Invalid email or password'));
      }
    } catch {
      setError(tr('تعذر الاتصال بالخادم', 'Could not reach the server'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-page">
      <ParticleField />
      <section className="login-art">
        <div className="login-art-head">
          <div className="brand-mark" style={{ width: 42, height: 42, flexBasis: 42 }}>
            <TrovaMark size={40} light />
          </div>
          <div className="login-art-brand">
            TROVA ERP
            <small>{tr('فلاتر المياه · عقود · صيانة · توزيع', 'Water filters · contracts · service · distribution')}</small>
          </div>
        </div>

        <div className="login-art-stage">
          <div>
            <h1>{tr('كل نقطة محسوبة.', 'Every drop accounted for.')}</h1>
            <p>
              {tr(
                'من توقيع العقد وتقسيط المبلغ، إلى زيارة تغيير الشمع وعهدة الفني، حتى القيد في الحسابات.',
                'From the signed contract and its installments, to the cartridge-change visit and the technician’s custody, all the way to the books.',
              )}
            </p>
          </div>
          <FilterColumn lang={lang} />
        </div>

        <div className="login-art-foot">{tr('العملة الأساسية: الجنيه المصري', 'Base currency: Egyptian pound')}</div>
      </section>

      <div className="login-form-wrap">
        <form className="login-card" onSubmit={submit}>
          <div className="login-enter">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22 }}>
              <div className="brand-mark login-card-mark">
                <TrovaMark size={28} light />
              </div>
              <button type="button" className="btn ghost sm login-lang" onClick={toggleLang}>
                <Icon name="globe" size={14} />
                {lang === 'ar' ? 'English' : 'العربية'}
              </button>
            </div>
            <h2>{tr('تسجيل الدخول', 'Sign in')}</h2>
            <div className="sub">{tr('أدخل بيانات حسابك للوصول إلى النظام', 'Enter your account details to continue')}</div>

            <Field label={tr('البريد الإلكتروني', 'Email')}>
              <Input
                type="email"
                required
                autoComplete="username"
                placeholder="name@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                style={{ direction: 'ltr' }}
              />
            </Field>
            <Field label={tr('كلمة المرور', 'Password')}>
              <Input
                type="password"
                required
                autoComplete="current-password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                style={{ direction: 'ltr' }}
              />
            </Field>

            {error ? (
              <div className="alert error" style={{ marginBottom: 14 }}>
                <Icon name="alert" size={16} />
                <span>{error}</span>
              </div>
            ) : null}

            <Button type="submit" block size="lg" loading={busy}>
              {tr('دخول', 'Sign in')}
            </Button>
            <div className="text-sm" style={{ marginTop: 10, textAlign: 'center' }}>
              <a href="/reset-password">{tr('لديك رابط إعادة تعيين؟', 'Have a password reset link?')}</a>
            </div>
            {slow ? (
              <div className="muted text-sm" style={{ marginTop: 10, textAlign: 'center' }}>
                {tr('جارٍ تشغيل الخادم، قد يستغرق ذلك بضع ثوانٍ…', 'Waking up the server, this may take a few seconds…')}
              </div>
            ) : null}
            <div className="login-foot">
              {tr('بالدخول أنت توافق على سياسات الشركة وسجل الرقابة.', 'By signing in you accept the company policies and audit trail.')}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
