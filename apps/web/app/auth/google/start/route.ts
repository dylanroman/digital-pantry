import { NextResponse, type NextRequest } from "next/server";

import {
  authorizationUrl,
  isGoogleSignInEnabled,
  newOAuthState,
  redirectUri,
  saveOAuthState,
} from "@/lib/auth/google";
import { ACCOUNT_PATH, LOGIN_PATH, safeNextPath } from "@/lib/auth/routes";
import { getSessionToken } from "@/lib/auth/session";

/**
 * Starts "Sign in with Google" (`?next=/path`), or "Connect Google" from the
 * Account page (`?intent=link`): remembers state, PKCE verifier and nonce in
 * a short-lived httpOnly cookie, then sends the browser to Google.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const intent = params.get("intent") === "link" ? "link" : "signin";
  const back = (path: string) =>
    NextResponse.redirect(new URL(path, request.url));

  if (!isGoogleSignInEnabled()) {
    return back(
      `${intent === "link" ? ACCOUNT_PATH : LOGIN_PATH}?google=disabled`,
    );
  }
  if (intent === "link" && !(await getSessionToken())) {
    return back(`${LOGIN_PATH}?next=${encodeURIComponent(ACCOUNT_PATH)}`);
  }

  const next =
    intent === "link" ? ACCOUNT_PATH : safeNextPath(params.get("next"));
  const oauth = newOAuthState(intent, next);
  await saveOAuthState(oauth);
  return NextResponse.redirect(
    authorizationUrl(oauth, redirectUri(request.url)),
  );
}
