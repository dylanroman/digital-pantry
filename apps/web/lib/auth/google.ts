import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { cookies } from "next/headers";

/**
 * Sign in with Google (OpenID Connect authorization code flow with PKCE).
 * The Next.js server talks to Google: it sends the browser to Google, then
 * exchanges the returned code for an ID token (with the client secret, which
 * never reaches the browser) and hands that token to the API, which verifies
 * it. The URLs are configurable so browser tests can use a fake Google.
 */

const OAUTH_COOKIE = "dp_google_oauth";
const LINK_COOKIE = "dp_google_link";
const OAUTH_MAX_AGE = 10 * 60;
export const CALLBACK_PATH = "/auth/google/callback";

export type GoogleIntent = "signin" | "link";

/** What the start route remembers for the callback (httpOnly cookie). */
export interface OAuthState {
  state: string;
  verifier: string;
  nonce: string;
  intent: GoogleIntent;
  next: string;
}

/** A LINK_REQUIRED sign-in waiting for the account's password. */
export interface PendingLink {
  linkToken: string;
  email: string;
  next: string;
}

function config() {
  return {
    clientId: process.env.GOOGLE_CLIENT_ID?.trim() || undefined,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim() || undefined,
    authUrl:
      process.env.GOOGLE_AUTH_URL?.trim() ||
      "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl:
      process.env.GOOGLE_TOKEN_URL?.trim() ||
      "https://oauth2.googleapis.com/token",
    appUrl: process.env.APP_URL?.trim() || undefined,
  };
}

/** Both the client id and secret are needed for the web flow. */
export function isGoogleSignInEnabled(): boolean {
  const { clientId, clientSecret } = config();
  return Boolean(clientId && clientSecret);
}

/** Must exactly match an "Authorized redirect URI" in Google Cloud Console. */
export function redirectUri(requestUrl: string): string {
  const base = config().appUrl ?? new URL(requestUrl).origin;
  return new URL(CALLBACK_PATH, base).toString();
}

const random = () => randomBytes(32).toString("base64url");

export function newOAuthState(intent: GoogleIntent, next: string): OAuthState {
  return { state: random(), verifier: random(), nonce: random(), intent, next };
}

export function authorizationUrl(oauth: OAuthState, redirect: string): string {
  const { clientId, authUrl } = config();
  const url = new URL(authUrl);
  url.search = new URLSearchParams({
    client_id: clientId ?? "",
    redirect_uri: redirect,
    response_type: "code",
    scope: "openid email profile",
    state: oauth.state,
    nonce: oauth.nonce,
    code_challenge: createHash("sha256")
      .update(oauth.verifier)
      .digest("base64url"),
    code_challenge_method: "S256",
    // Let people pick which Google account to use.
    prompt: "select_account",
  }).toString();
  return url.toString();
}

/** Exchanges the authorization code for Google's ID token. */
export async function exchangeCode(
  code: string,
  verifier: string,
  redirect: string,
): Promise<string> {
  const { clientId, clientSecret, tokenUrl } = config();
  const response = await fetch(tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId ?? "",
      client_secret: clientSecret ?? "",
      redirect_uri: redirect,
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error(`Google token endpoint returned ${response.status}`);
  }
  const body = (await response.json()) as { id_token?: unknown };
  if (typeof body.id_token !== "string") {
    throw new Error("Google returned no ID token");
  }
  return body.id_token;
}

// ------------------------------------------------------------------ cookies

const cookieOptions = (path: string) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  // Lax: sent on the top-level redirect back from Google.
  sameSite: "lax" as const,
  path,
  maxAge: OAUTH_MAX_AGE,
});

const encode = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

function decode<T>(raw: string | undefined, keys: (keyof T)[]): T | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(Buffer.from(raw, "base64url").toString()) as T;
    return keys.every((key) => typeof value[key] === "string") ? value : null;
  } catch {
    return null;
  }
}

export async function saveOAuthState(oauth: OAuthState) {
  (await cookies()).set(
    OAUTH_COOKIE,
    encode(oauth),
    cookieOptions("/auth/google"),
  );
}

/** Reads and deletes the state, so each sign-in attempt is used once. */
export async function takeOAuthState(): Promise<OAuthState | null> {
  const store = await cookies();
  const value = decode<OAuthState>(store.get(OAUTH_COOKIE)?.value, [
    "state",
    "verifier",
    "nonce",
    "intent",
    "next",
  ]);
  store.delete({ name: OAUTH_COOKIE, path: "/auth/google" });
  return value;
}

export async function savePendingLink(link: PendingLink) {
  (await cookies()).set(LINK_COOKIE, encode(link), cookieOptions("/"));
}

export async function getPendingLink(): Promise<PendingLink | null> {
  return decode<PendingLink>((await cookies()).get(LINK_COOKIE)?.value, [
    "linkToken",
    "email",
    "next",
  ]);
}

export async function clearPendingLink() {
  (await cookies()).delete(LINK_COOKIE);
}
