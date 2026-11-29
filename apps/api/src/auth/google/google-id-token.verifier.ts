import {
  createPublicKey,
  type JsonWebKeyInput,
  type KeyObject,
  verify as verifySignature,
} from "node:crypto";

import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { httpGet } from "../../common/utils/http.js";
import type { EnvironmentVariables } from "../../config/env.validation.js";

/** What we use from a verified Google ID token. */
export interface GoogleIdentity {
  /** Google's stable, unique user id. */
  sub: string;
  email: string;
  givenName: string | null;
  familyName: string | null;
  fullName: string | null;
}

export class GoogleSignInDisabledError extends Error {}
/** The token is malformed, forged, expired, or not for this app. */
export class InvalidGoogleTokenError extends Error {}
export class GoogleEmailNotVerifiedError extends Error {}
/** Google's signing keys couldn't be fetched. */
export class GoogleUnavailableError extends Error {}

interface Jwks {
  keys: (JsonWebKeyInput["key"] & { kid?: string; kty?: string })[];
  /** From Cache-Control max-age. */
  maxAgeSeconds: number;
}

const CLOCK_SKEW_SECONDS = 60;
const DEFAULT_KEY_TTL_SECONDS = 60 * 60;
/** Don't refetch keys for an unknown `kid` more often than this. */
const MIN_REFETCH_MS = 60_000;
const FETCH_TIMEOUT_MS = 5_000;

const decodeJson = (part: string): Record<string, unknown> => {
  const value: unknown = JSON.parse(Buffer.from(part, "base64url").toString());
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new InvalidGoogleTokenError("Malformed token");
  }
  return value as Record<string, unknown>;
};

const optionalString = (value: unknown, max = 100): string | null =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;

/**
 * Verifies Google ID tokens (RS256 JWTs) as Google documents: the signature
 * against Google's published keys, the issuer, the audience (our client id),
 * expiry, the nonce the web app sent, and a verified email.
 * https://developers.google.com/identity/openid-connect/openid-connect#validatinganidtoken
 */
@Injectable()
export class GoogleIdTokenVerifier {
  private readonly logger = new Logger(GoogleIdTokenVerifier.name);
  private keys = new Map<string, KeyObject>();
  private keysExpireAt = 0;
  private lastFetchAt = 0;

  constructor(
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  isConfigured(): boolean {
    return Boolean(this.config.get("GOOGLE_CLIENT_ID", { infer: true }));
  }

  async verify(
    idToken: string,
    expectedNonce?: string,
  ): Promise<GoogleIdentity> {
    const clientId = this.config.get("GOOGLE_CLIENT_ID", { infer: true });
    if (!clientId) throw new GoogleSignInDisabledError("Not configured");

    const parts = idToken.split(".");
    if (parts.length !== 3 || parts.some((part) => !part)) {
      throw new InvalidGoogleTokenError("Malformed token");
    }
    const [headerPart, payloadPart, signaturePart] = parts as [
      string,
      string,
      string,
    ];
    let header: Record<string, unknown>;
    let claims: Record<string, unknown>;
    try {
      header = decodeJson(headerPart);
      claims = decodeJson(payloadPart);
    } catch {
      throw new InvalidGoogleTokenError("Malformed token");
    }
    if (header.alg !== "RS256" || typeof header.kid !== "string") {
      throw new InvalidGoogleTokenError("Unexpected token algorithm");
    }

    const key = await this.signingKey(header.kid);
    const valid = verifySignature(
      "RSA-SHA256",
      Buffer.from(`${headerPart}.${payloadPart}`),
      key,
      Buffer.from(signaturePart, "base64url"),
    );
    if (!valid) throw new InvalidGoogleTokenError("Bad signature");

    const issuers = this.config
      .get("GOOGLE_ISSUERS", { infer: true })
      .split(",")
      .map((issuer) => issuer.trim());
    if (typeof claims.iss !== "string" || !issuers.includes(claims.iss)) {
      throw new InvalidGoogleTokenError("Wrong issuer");
    }
    const audience = claims.aud;
    const audiences = Array.isArray(audience) ? audience : [audience];
    if (!audiences.includes(clientId)) {
      throw new InvalidGoogleTokenError("Token is for another app");
    }
    const now = Math.floor(Date.now() / 1000);
    if (
      typeof claims.exp !== "number" ||
      claims.exp < now - CLOCK_SKEW_SECONDS
    ) {
      throw new InvalidGoogleTokenError("Token expired");
    }
    if (
      typeof claims.iat === "number" &&
      claims.iat > now + CLOCK_SKEW_SECONDS
    ) {
      throw new InvalidGoogleTokenError("Token issued in the future");
    }
    if (expectedNonce !== undefined && claims.nonce !== expectedNonce) {
      throw new InvalidGoogleTokenError("Nonce mismatch");
    }
    const sub = optionalString(claims.sub, 255);
    const email = optionalString(claims.email, 254);
    if (!sub || !email) {
      throw new InvalidGoogleTokenError("Token has no subject or email");
    }
    if (claims.email_verified !== true && claims.email_verified !== "true") {
      throw new GoogleEmailNotVerifiedError("Email not verified");
    }
    return {
      sub,
      email,
      givenName: optionalString(claims.given_name),
      familyName: optionalString(claims.family_name),
      fullName: optionalString(claims.name, 200),
    };
  }

  /** Cached by Cache-Control; refetched when Google rotates its keys. */
  private async signingKey(kid: string): Promise<KeyObject> {
    const now = Date.now();
    const cached = this.keys.get(kid);
    if (cached && now < this.keysExpireAt) return cached;
    if (
      !cached &&
      now < this.keysExpireAt &&
      now - this.lastFetchAt < MIN_REFETCH_MS
    ) {
      throw new InvalidGoogleTokenError("Unknown signing key");
    }

    let jwks: Jwks;
    try {
      jwks = await this.fetchJwks();
    } catch (error) {
      this.logger.warn({ err: error }, "Fetching Google signing keys failed");
      throw new GoogleUnavailableError("Couldn't fetch Google's signing keys");
    }
    const keys = new Map<string, KeyObject>();
    for (const jwk of jwks.keys) {
      if (!jwk.kid || jwk.kty !== "RSA") continue;
      try {
        keys.set(jwk.kid, createPublicKey({ key: jwk, format: "jwk" }));
      } catch {
        // Skip keys Node can't import.
      }
    }
    this.keys = keys;
    this.lastFetchAt = now;
    this.keysExpireAt = now + jwks.maxAgeSeconds * 1000;

    const key = keys.get(kid);
    if (!key) throw new InvalidGoogleTokenError("Unknown signing key");
    return key;
  }

  /** Overridable in tests. */
  protected async fetchJwks(): Promise<Jwks> {
    const response = await httpGet(
      this.config.get("GOOGLE_JWKS_URL", { infer: true }),
      { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
    );
    if (!response.ok) throw new Error(`JWKS returned ${response.status}`);
    const body = (await response.json()) as { keys?: unknown };
    if (!Array.isArray(body.keys)) throw new Error("JWKS has no keys");
    const maxAge = /max-age=(\d+)/.exec(
      response.headers.get("cache-control") ?? "",
    );
    return {
      keys: body.keys as Jwks["keys"],
      maxAgeSeconds: maxAge ? Number(maxAge[1]) : DEFAULT_KEY_TTL_SECONDS,
    };
  }
}
