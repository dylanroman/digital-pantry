import { NextResponse, type NextRequest } from "next/server";

import { apiRequest } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import type { GoogleSignInResponse, SignInMethods } from "@/lib/api/types";
import {
  exchangeCode,
  redirectUri,
  savePendingLink,
  takeOAuthState,
} from "@/lib/auth/google";
import {
  ACCOUNT_PATH,
  LINK_GOOGLE_PATH,
  LOGIN_PATH,
  safeNextPath,
} from "@/lib/auth/routes";
import {
  getSessionToken,
  setSessionCookie,
  setWelcomeCookie,
} from "@/lib/auth/session";

/** API error codes -> short `?google=` reasons the pages explain. */
function reason(error: unknown): string {
  if (!isApiError(error)) return "failed";
  switch (error.code) {
    case "GOOGLE_EMAIL_NOT_VERIFIED":
      return "unverified";
    case "GOOGLE_SIGN_IN_DISABLED":
      return "disabled";
    case "GOOGLE_EMAIL_MISMATCH":
      return "email-mismatch";
    case "GOOGLE_ACCOUNT_IN_USE":
      return "in-use";
    case "GOOGLE_ALREADY_LINKED":
      return "already-linked";
    case "GOOGLE_ACCOUNT_MISMATCH":
      return "other-google";
    default:
      return error.status === 429 ? "rate-limited" : "failed";
  }
}

/**
 * Google redirects here with `code` and `state`. Checks the state, exchanges
 * the code for an ID token, and lets the API sign in, create an account,
 * link Google, or ask for the existing account's password.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const go = (path: string) =>
    NextResponse.redirect(new URL(path, request.url));

  const oauth = await takeOAuthState();
  const fallback = oauth?.intent === "link" ? ACCOUNT_PATH : LOGIN_PATH;
  if (!oauth || params.get("state") !== oauth.state) {
    return go(`${fallback}?google=failed`);
  }
  if (params.get("error")) {
    return go(
      `${fallback}?google=${params.get("error") === "access_denied" ? "cancelled" : "failed"}`,
    );
  }
  const code = params.get("code");
  if (!code) return go(`${fallback}?google=failed`);

  let idToken: string;
  try {
    idToken = await exchangeCode(
      code,
      oauth.verifier,
      redirectUri(request.url),
    );
  } catch {
    return go(`${fallback}?google=failed`);
  }

  if (oauth.intent === "link") {
    const token = await getSessionToken();
    if (!token)
      return go(`${LOGIN_PATH}?next=${encodeURIComponent(ACCOUNT_PATH)}`);
    try {
      await apiRequest<SignInMethods>("/auth/google/link", {
        method: "POST",
        body: { idToken, nonce: oauth.nonce },
        token,
      });
    } catch (error) {
      if (
        isApiError(error) &&
        error.status === 401 &&
        error.code === "UNAUTHORIZED"
      ) {
        return go("/auth/expired");
      }
      return go(`${ACCOUNT_PATH}?google=${reason(error)}`);
    }
    return go(`${ACCOUNT_PATH}?google=linked`);
  }

  let result: GoogleSignInResponse;
  try {
    ({ data: result } = await apiRequest<GoogleSignInResponse>("/auth/google", {
      method: "POST",
      body: { idToken, nonce: oauth.nonce },
    }));
  } catch (error) {
    return go(`${LOGIN_PATH}?google=${reason(error)}`);
  }

  if (result.status === "LINK_REQUIRED" && result.linkToken) {
    await savePendingLink({
      linkToken: result.linkToken,
      email: result.email,
      next: oauth.next,
    });
    return go(LINK_GOOGLE_PATH);
  }
  if (!result.auth) return go(`${LOGIN_PATH}?google=failed`);

  await setSessionCookie(result.auth.accessToken, result.auth.expiresIn);
  if (result.status === "ACCOUNT_CREATED") await setWelcomeCookie();
  return go(safeNextPath(oauth.next));
}
