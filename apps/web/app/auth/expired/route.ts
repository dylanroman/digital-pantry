import { NextResponse, type NextRequest } from "next/server";

import { LOGIN_PATH } from "@/lib/auth/routes";
import { clearSessionCookie } from "@/lib/auth/session";

/**
 * Server Components can't change cookies, so when the API rejects a token
 * they redirect here: clear the cookie, then go to the login page.
 */
export async function GET(request: NextRequest) {
  await clearSessionCookie();
  return NextResponse.redirect(new URL(`${LOGIN_PATH}?expired=1`, request.url));
}
