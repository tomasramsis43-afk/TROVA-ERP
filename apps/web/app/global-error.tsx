'use client';

import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';
import './fonts.css';
import './globals.css';

/** Last-resort screen when the root layout itself fails. The error is reported to Sentry (when enabled). */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="ar" dir="rtl">
      <body>
        <main className="card" style={{ maxWidth: 480, margin: '15vh auto', padding: 24, textAlign: 'center' }}>
          <h1 style={{ fontSize: 20, marginBlockEnd: 8 }}>تعذّر فتح البرنامج</h1>
          <p style={{ color: 'var(--text-2)', marginBlockEnd: 4 }}>حدث خطأ غير متوقع وتم إبلاغ فريق الدعم. أعد المحاولة.</p>
          <p lang="en" dir="ltr" style={{ color: 'var(--text-2)', marginBlockEnd: 16 }}>Something went wrong and it was reported. Try again.</p>
          {error.digest ? <p style={{ fontSize: 12, marginBlockEnd: 16 }}>Ref: {error.digest}</p> : null}
          <button type="button" className="btn" onClick={reset}>إعادة المحاولة · Try again</button>
        </main>
      </body>
    </html>
  );
}
