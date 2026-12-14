import { NextResponse } from 'next/server';
import { API_URL } from '@/lib/session';

/** Public proxy for the one-time password reset link; keeps the backend URL server-side. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  let res: Response;
  try {
    res = await fetch(`${API_URL}/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: body?.token, newPassword: body?.newPassword }),
      cache: 'no-store',
    });
  } catch {
    return NextResponse.json(
      { message: 'الخادم غير متاح، حاول مرة أخرى بعد لحظات / API server is unreachable' },
      { status: 503 },
    );
  }
  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    return NextResponse.json(
      { message: payload?.message ?? 'رابط إعادة التعيين غير صالح أو منتهي / Invalid or expired reset link' },
      { status: res.status },
    );
  }
  return NextResponse.json({ ok: true });
}
