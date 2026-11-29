import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";

import { Logger } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";

import type { EnvironmentVariables } from "../../config/env.validation.js";
import { namesFrom } from "./google-auth.service.js";
import {
  GoogleEmailNotVerifiedError,
  GoogleIdTokenVerifier,
  GoogleSignInDisabledError,
  GoogleUnavailableError,
  InvalidGoogleTokenError,
} from "./google-id-token.verifier.js";

const CLIENT_ID = "test-client.apps.googleusercontent.com";
const { publicKey, privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const other = generateKeyPairSync("rsa", { modulusLength: 2048 });

class TestVerifier extends GoogleIdTokenVerifier {
  fetches = 0;
  failFetch = false;
  protected override fetchJwks() {
    this.fetches++;
    if (this.failFetch) return Promise.reject(new Error("offline"));
    return Promise.resolve({
      keys: [{ ...publicKey.export({ format: "jwk" }), kid: "k1" }],
      maxAgeSeconds: 3600,
    });
  }
}

function config(values: Partial<EnvironmentVariables>) {
  const all: Partial<EnvironmentVariables> = {
    GOOGLE_CLIENT_ID: CLIENT_ID,
    GOOGLE_ISSUERS: "https://accounts.google.com,accounts.google.com",
    GOOGLE_JWKS_URL: "https://example.test/jwks",
    ...values,
  };
  return {
    get: (key: keyof EnvironmentVariables) => all[key],
  } as unknown as ConfigService<EnvironmentVariables, true>;
}

const now = () => Math.floor(Date.now() / 1000);
function token(
  claims: Record<string, unknown>,
  {
    key = privateKey,
    kid = "k1",
    alg = "RS256",
  }: { key?: KeyObject; kid?: string; alg?: string } = {},
) {
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const body = `${encode({ alg, kid, typ: "JWT" })}.${encode({
    iss: "https://accounts.google.com",
    aud: CLIENT_ID,
    sub: "1234567890",
    email: "ada@gmail.com",
    email_verified: true,
    given_name: "Ada",
    family_name: "Lovelace",
    name: "Ada Lovelace",
    nonce: "n-1",
    iat: now(),
    exp: now() + 3600,
    ...claims,
  })}`;
  return `${body}.${sign("RSA-SHA256", Buffer.from(body), key).toString("base64url")}`;
}

describe("GoogleIdTokenVerifier", () => {
  beforeAll(() => {
    jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
  });

  it("returns the identity from a valid token", async () => {
    const verifier = new TestVerifier(config({}));
    await expect(verifier.verify(token({}), "n-1")).resolves.toEqual({
      sub: "1234567890",
      email: "ada@gmail.com",
      givenName: "Ada",
      familyName: "Lovelace",
      fullName: "Ada Lovelace",
    });
  });

  it("caches Google's keys", async () => {
    const verifier = new TestVerifier(config({}));
    await verifier.verify(token({}));
    await verifier.verify(token({}));
    expect(verifier.fetches).toBe(1);
  });

  it.each([
    ["a forged signature", token({}, { key: other.privateKey })],
    ["another app's token", token({ aud: "someone-else" })],
    ["a different issuer", token({ iss: "https://evil.example" })],
    ["an expired token", token({ exp: now() - 3600 })],
    ["an unknown key id", token({}, { kid: "nope" })],
    ["HS256", token({}, { alg: "HS256" })],
    ["garbage", "not.a.jwt"],
    ["no email", token({ email: undefined })],
  ])("rejects %s", async (_label, value) => {
    const verifier = new TestVerifier(config({}));
    await expect(verifier.verify(value, "n-1")).rejects.toBeInstanceOf(
      InvalidGoogleTokenError,
    );
  });

  it("checks the nonce when one is expected", async () => {
    const verifier = new TestVerifier(config({}));
    await expect(verifier.verify(token({}), "other")).rejects.toBeInstanceOf(
      InvalidGoogleTokenError,
    );
  });

  it("requires a verified email", async () => {
    const verifier = new TestVerifier(config({}));
    await expect(
      verifier.verify(token({ email_verified: false })),
    ).rejects.toBeInstanceOf(GoogleEmailNotVerifiedError);
  });

  it("reports when it isn't configured or can't reach Google", async () => {
    await expect(
      new TestVerifier(config({ GOOGLE_CLIENT_ID: undefined })).verify(
        token({}),
      ),
    ).rejects.toBeInstanceOf(GoogleSignInDisabledError);
    const offline = new TestVerifier(config({}));
    offline.failFetch = true;
    await expect(offline.verify(token({}))).rejects.toBeInstanceOf(
      GoogleUnavailableError,
    );
  });
});

describe("namesFrom", () => {
  it("uses given and family names, then the full name, then the email", () => {
    expect(
      namesFrom(
        { givenName: "Ada", familyName: "Lovelace", fullName: null },
        "a@x.io",
      ),
    ).toEqual({ firstName: "Ada", lastName: "Lovelace" });
    expect(
      namesFrom(
        {
          givenName: null,
          familyName: null,
          fullName: "Grace Brewster Hopper",
        },
        "g@x.io",
      ),
    ).toEqual({ firstName: "Grace", lastName: "Brewster Hopper" });
    expect(
      namesFrom(
        { givenName: null, familyName: null, fullName: null },
        "cher@x.io",
      ),
    ).toEqual({ firstName: "cher", lastName: "" });
  });
});
