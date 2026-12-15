/** Pages anyone may open without a session: sign-in, and the one-time reset / invitation link. */
const PUBLIC_PAGES = ['/login', '/reset-password'];

const matches = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

/**
 * Where the middleware sends a page request, or null to let it through.
 * The API still verifies the token on every call; this only keeps signed-out visitors on the public pages.
 */
export function redirectFor(pathname: string, loggedIn: boolean): string | null {
  const isPublic = PUBLIC_PAGES.some((p) => matches(pathname, p));
  if (!loggedIn && !isPublic) return '/login';
  // A signed-in user opening /login goes to the app; a reset link still opens (it may be for another account).
  if (loggedIn && matches(pathname, '/login')) return '/dashboard';
  return null;
}
