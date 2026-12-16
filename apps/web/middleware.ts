import { NextRequest, NextResponse } from 'next/server';
import { redirectFor } from './lib/route-access';

/** Pages need a session cookie; the API itself still verifies the token on every call. */
export function middleware(req: NextRequest) {
  const loggedIn = req.cookies.has('erp_refresh');
  const target = redirectFor(req.nextUrl.pathname, loggedIn);
  return target ? NextResponse.redirect(new URL(target, req.url)) : NextResponse.next();
}

// Static files (fonts, service worker, manifest, offline page) are public: redirecting them to /login breaks the login page itself.
export const config = { matcher: ['/((?!api|_next|favicon.ico|icon.svg|icon-192.png|icon-512.png|fonts/|sw.js|manifest.json|offline.html).*)'] };
