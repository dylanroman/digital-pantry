import "server-only";

import { cookies } from "next/headers";

import { SESSION_COOKIE } from "./routes";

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
  (await cookies()).delete(SESSION_COOKIE);
}
