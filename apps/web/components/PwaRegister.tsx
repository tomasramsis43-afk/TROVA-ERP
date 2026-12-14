'use client';

import React, { useEffect, useState } from 'react';
import { flushQueue, listQueue } from '@/lib/offlineQueue';

export function PwaRegister() {
  const [offline, setOffline] = useState(false);
  const [pending, setPending] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);

    const refreshPending = async () => {
      try { setPending((await listQueue()).length); } catch { /* ignore */ }
    };
    refreshPending();

    const flush = async () => {
      if (!navigator.onLine) return;
      const { ok } = await flushQueue();
      if (ok > 0) refreshPending();
    };
    const update = () => { setOffline(!navigator.onLine); if (navigator.onLine) flush(); };
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    const interval = window.setInterval(refreshPending, 15000);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
      window.clearInterval(interval);
    };
  }, []);

  if (!offline && pending === 0) return null;
  return (
    <div
      style={{
        position: 'fixed',
        bottom: 12,
        insetInlineStart: 12,
        zIndex: 9999,
        background: offline ? '#d98300' : '#2f6bff',
        color: '#fff',
        padding: '8px 14px',
        borderRadius: 10,
        fontSize: 13,
        boxShadow: '0 4px 12px rgba(0,0,0,.2)',
        display: 'flex',
        gap: 8,
        alignItems: 'center',
      }}
    >
      {offline ? 'غير متصل' : 'متصل'}
      {pending > 0 ? ` · ${pending} في انتظار المزامنة` : ''}
    </div>
  );
}