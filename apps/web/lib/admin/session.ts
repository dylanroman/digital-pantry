import "server-only";

import { cookies } from "next/headers";

import { ADMIN_PATH } from "../auth/routes";

const COOKIE = "dp_admin";

/** The admin's token. Separate from the user's, and only sent to /admin. */
export async function getAdminToken(): Promise<string | undefined> {
  return (await cookies()).get(COOKIE)?.value || undefined;
}

export async function setAdminCookie(token: string, maxAgeSeconds: number) {
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: ADMIN_PATH,
    maxAge: maxAgeSeconds,
  });
}

export async function clearAdminCookie() {
  (await cookies()).delete({ name: COOKIE, path: ADMIN_PATH });
}
