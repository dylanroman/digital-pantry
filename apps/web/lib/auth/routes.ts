/** Route rules shared by proxy.ts, auth actions, and pages (no server deps). */

export const LOGIN_PATH = "/login";
export const SIGNUP_PATH = "/signup";
export const HOME_PATH = "/pantries";
export const ACCOUNT_PATH = "/account";
/** Confirm an existing account's password to link Google. */
export const LINK_GOOGLE_PATH = "/link-google";
/** Not linked from anywhere, and not part of the users' login. */
export const ADMIN_PATH = "/admin";
export const ADMIN_LOGIN_PATH = "/admin/login";
export const SESSION_COOKIE = "dp_session";
/** Set when an account is created, until its welcome is closed. */
export const WELCOME_COOKIE = "dp_welcome";

const AUTH_PAGES = new Set([LOGIN_PATH, SIGNUP_PATH, LINK_GOOGLE_PATH]);
const PUBLIC_PREFIXES = ["/auth/"];

export function isAuthPage(pathname: string): boolean {
  return AUTH_PAGES.has(pathname);
}

export function isPublicPath(pathname: string): boolean {
  return (
    isAuthPage(pathname) || PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))
  );
}

/**
 * Only same-site relative paths are allowed as post-login destinations, so a
 * crafted `?next=https://evil.example` can't redirect users off the site.
 */
export function safeNextPath(next: unknown): string {
  if (typeof next !== "string") return HOME_PATH;
  if (
    !next.startsWith("/") ||
    next.startsWith("//") ||
    next.startsWith("/\\")
  ) {
    return HOME_PATH;
  }
  if (isAuthPage(next.split("?")[0] ?? "")) return HOME_PATH;
  return next;
}

/**
 * Optimistic redirect for proxy.ts, based only on whether a session cookie is
 * present. The API still verifies the token on every request.
 */
export function getProxyRedirect(
  pathname: string,
  search: string,
  hasSession: boolean,
): string | null {
  if (pathname === "/") return hasSession ? HOME_PATH : LOGIN_PATH;
  // Admin pages check the admin login themselves.
  if (pathname === ADMIN_PATH || pathname.startsWith(`${ADMIN_PATH}/`)) {
    return null;
  }
  if (hasSession && isAuthPage(pathname)) return HOME_PATH;
  if (!hasSession && !isPublicPath(pathname)) {
    return `${LOGIN_PATH}?next=${encodeURIComponent(pathname + search)}`;
  }
  return null;
}
