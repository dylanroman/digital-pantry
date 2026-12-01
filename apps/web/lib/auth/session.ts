import "server-only";

import { cookies } from "next/headers";

import { SESSION_COOKIE, WELCOME_COOKIE } from "./routes";

/** The API's access token, kept in an httpOnly cookie the browser can't read. */
export async function getSessionToken(): Promise<string | undefined> {
  return (await cookies()).get(SESSION_COOKIE)?.value || undefined;
}

/** Only callable from Server Actions and Route Handlers. */
export async function setSessionCookie(token: string, maxAgeSeconds: number) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    // The cookie disappears when the token expires, so the proxy sends the
    // user to the login page instead of making requests that would fail.
    maxAge: maxAgeSeconds,
  });
}

/** Only callable from Server Actions and Route Handlers. */
export async function clearSessionCookie() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  // It was for the account that was logged in.
  jar.delete(WELCOME_COOKIE);
}

/**
 * Shows the welcome on the next page. The page forgets it when it's closed,
 * so scripts can read it. Only callable from Server Actions and Route Handlers.
 */
export async function setWelcomeCookie() {
  (await cookies()).set(WELCOME_COOKIE, "1", {
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 24 * 60 * 60,
  });
}

export async function isWelcomed(): Promise<boolean> {
  return !(await cookies()).has(WELCOME_COOKIE);
}
