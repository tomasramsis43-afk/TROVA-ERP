import { NextRequest, NextResponse } from 'next/server';
import { ACCESS_COOKIE, API_URL, REFRESH_COOKIE, TokenPair, storeTokens } from '@/lib/session';
import { createRefreshDeduplicator } from '@/lib/refresh-dedup';
import { cookies } from 'next/headers';

export const dynamic = 'force-dynamic';

// 30s: covers parallel requests that carried the old cookie when the refresh completed.
const dedupRefresh = createRefreshDeduplicator<TokenPair>({ ttlMs: 30_000 });

/** Passes the visitor's address on, so the API's per-IP limits and audit log do not see one shared server address. */
// Kept in a constant on purpose: the route audit script treats string literals passed to get() as API paths.
const FORWARDED_FOR = 'x-forwarded-for';

function clientAddress(req: NextRequest): Record<string, string> {
  const forwarded = req.headers.get(FORWARDED_FOR);
  return forwarded ? { 'X-Forwarded-For': forwarded } : {};
}

async function forward(req: NextRequest, path: string[], token: string | undefined): Promise<Response> {
  const url = `${API_URL}/${path.join('/')}${req.nextUrl.search}`;
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  return fetch(url, {
    method: req.method,
    headers: {
      ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...clientAddress(req),
    },
    body: hasBody ? await req.text() : undefined,
    cache: 'no-store',
  });
}

/** Rotates the token pair once when the access token has expired, sharing inflight refreshes. */
async function refresh(): Promise<string | null> {
  const refreshToken = (await cookies()).get(REFRESH_COOKIE)?.value;
  if (!refreshToken) return null;
  const pair = await dedupRefresh(refreshToken, async () => {
    const res = await fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
      cache: 'no-store',
    }).catch(() => null);
    if (!res || !res.ok) return null;
    return (await res.json()) as TokenPair;
  });
  if (!pair) return null;
  await storeTokens(pair);
  return pair.accessToken;
}

async function handle(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  try {
    const { path } = await params;
    let token = (await cookies()).get(ACCESS_COOKIE)?.value;
    let upstream = await forward(req, path, token);
    if (upstream.status === 401) {
      token = (await refresh()) ?? undefined;
      if (!token) return NextResponse.json({ message: 'Session expired' }, { status: 401 });
      upstream = await forward(req, path, token);
    }
    // Pass the body through untouched so Excel/PDF downloads keep working.
    const headers = new Headers();
    for (const h of ['content-type', 'content-disposition']) {
      const v = upstream.headers.get(h);
      if (v) headers.set(h, v);
    }
    return new NextResponse(upstream.body, { status: upstream.status, headers });
  } catch {
    return NextResponse.json({ message: 'Upstream API is unreachable or starting up' }, { status: 503 });
  }
}

export { handle as GET, handle as POST, handle as PATCH, handle as DELETE, handle as PUT };
