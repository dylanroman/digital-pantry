import { NextResponse, type NextRequest } from "next/server";

import { getProxyRedirect, SESSION_COOKIE } from "@/lib/auth/routes";

/**
 * Optimistic route protection: only checks that a session cookie exists.
 * The API verifies the token on every request; an expired or invalid token
 * sends the user back to the login page from the page or action that used it.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const hasSession = Boolean(request.cookies.get(SESSION_COOKIE)?.value);
  const destination = getProxyRedirect(pathname, search, hasSession);
  return destination
    ? NextResponse.redirect(new URL(destination, request.url))
    : NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
