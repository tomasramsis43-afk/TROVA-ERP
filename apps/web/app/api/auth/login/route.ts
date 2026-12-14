import { NextResponse } from 'next/server';
import { API_URL, TokenPair, storeTokens } from '@/lib/session';

// Kept in a constant on purpose: the route audit script treats string literals passed to get() as API paths.
const FORWARDED_FOR = 'x-forwarded-for';

export async function POST(req: Request) {
  const forwardedFor = req.headers.get(FORWARDED_FOR);
  const body = await req.json().catch(() => null);
  let res: Response;
  try {
    res = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(forwardedFor ? { 'X-Forwarded-For': forwardedFor } : {}),
      },
      body: JSON.stringify({ email: body?.email, password: body?.password }),
      cache: 'no-store',
    });
  } catch {
    return NextResponse.json(
      { message: 'الخادم غير متاح أو قيد التشغيل، حاول مرة أخرى بعد لحظات / API server is starting up or unreachable' },
      { status: 503 },
    );
  }
  if (!res.ok) return NextResponse.json({ message: 'Invalid email or password' }, { status: res.status === 429 ? 429 : 401 });
  await storeTokens((await res.json()) as TokenPair);
  return NextResponse.json({ ok: true });
}
