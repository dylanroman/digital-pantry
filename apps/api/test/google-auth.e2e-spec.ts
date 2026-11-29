import {
  GoogleEmailNotVerifiedError,
  type GoogleIdentity,
  GoogleIdTokenVerifier,
  GoogleSignInDisabledError,
  InvalidGoogleTokenError,
} from "../src/auth/google/google-id-token.verifier.js";
import {
  createTestApp,
  registerUser,
  type RegisteredUser,
  resetDatabase,
  STRONG_PASSWORD,
  type TestContext,
} from "./utils/test-app.js";

/**
 * Stands in for Google: a "token" is `fake:` + JSON of the identity, plus
 * `nonce` and `emailVerified`. Signature checks are unit-tested separately.
 */
class FakeGoogleVerifier {
  configured = true;
  isConfigured() {
    return this.configured;
  }
  verify(idToken: string, nonce?: string): Promise<GoogleIdentity> {
    if (!this.configured) {
      return Promise.reject(new GoogleSignInDisabledError("off"));
    }
    if (!idToken.startsWith("fake:")) {
      return Promise.reject(new InvalidGoogleTokenError("bad"));
    }
    const claims = JSON.parse(idToken.slice(5)) as GoogleIdentity & {
      nonce?: string;
      emailVerified?: boolean;
    };
    if (nonce !== undefined && claims.nonce !== nonce) {
      return Promise.reject(new InvalidGoogleTokenError("nonce"));
    }
    if (claims.emailVerified === false) {
      return Promise.reject(new GoogleEmailNotVerifiedError("unverified"));
    }
    return Promise.resolve({
      sub: claims.sub,
      email: claims.email,
      givenName: claims.givenName ?? null,
      familyName: claims.familyName ?? null,
      fullName: claims.fullName ?? null,
    });
  }
}

const googleToken = (
  sub: string,
  email: string,
  extra: Record<string, unknown> = {},
) =>
  `fake:${JSON.stringify({ sub, email, givenName: "Grace", familyName: "Hopper", ...extra })}`;

interface SignInBody {
  data: {
    status: "SIGNED_IN" | "ACCOUNT_CREATED" | "LINK_REQUIRED";
    email: string;
    auth: {
      accessToken: string;
      user: {
        userId: string;
        email: string;
        firstName: string;
        lastName: string;
      };
    } | null;
    linkToken: string | null;
  };
}
interface MethodsBody {
  data: {
    email: string;
    password: boolean;
    google: { linked: boolean; linkedAt: string | null };
    googleAvailable: boolean;
  };
}

describe("Sign in with Google (e2e)", () => {
  let ctx: TestContext;
  const google = new FakeGoogleVerifier();

  beforeAll(async () => {
    ctx = await createTestApp((builder) =>
      builder.overrideProvider(GoogleIdTokenVerifier).useValue(google),
    );
  });

  beforeEach(async () => {
    google.configured = true;
    await resetDatabase(ctx.prisma);
  });

  afterAll(() => ctx.close());

  const signIn = (idToken: string, nonce?: string) =>
    ctx.http().post("/auth/google").send({ idToken, nonce });
  const methods = (auth: { Authorization: string }) =>
    ctx.http().get("/auth/sign-in-methods").set(auth);
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  describe("POST /auth/google", () => {
    it("creates an account for a new email, then signs in to it", async () => {
      const created = await signIn(
        googleToken("g-1", "Grace@Gmail.com"),
      ).expect(200);
      const body = (created.body as SignInBody).data;
      expect(body).toMatchObject({
        status: "ACCOUNT_CREATED",
        email: "grace@gmail.com",
        linkToken: null,
        auth: {
          user: {
            email: "grace@gmail.com",
            firstName: "Grace",
            lastName: "Hopper",
          },
        },
      });
      const userId = body.auth!.user.userId;

      // The new account has no password, and Google is linked.
      const me = await methods(bearer(body.auth!.accessToken)).expect(200);
      expect((me.body as MethodsBody).data).toMatchObject({
        email: "grace@gmail.com",
        password: false,
        google: { linked: true },
        googleAvailable: true,
      });

      const again = await signIn(googleToken("g-1", "grace@gmail.com")).expect(
        200,
      );
      expect((again.body as SignInBody).data).toMatchObject({
        status: "SIGNED_IN",
        auth: { user: { userId } },
      });
      expect(await ctx.prisma.user.count()).toBe(1);
    });

    it("signs in by Google's user id even if the Google email changed", async () => {
      await signIn(googleToken("g-1", "old@gmail.com")).expect(200);
      const res = await signIn(googleToken("g-1", "new@gmail.com")).expect(200);
      expect((res.body as SignInBody).data).toMatchObject({
        status: "SIGNED_IN",
        email: "old@gmail.com",
      });
    });

    it("asks to link (never links by email alone) when the email already has an account", async () => {
      const ada = await registerUser(ctx, { email: "ada@example.com" });
      const res = await signIn(googleToken("g-ada", "ADA@example.com")).expect(
        200,
      );
      const body = (res.body as SignInBody).data;
      expect(body).toMatchObject({
        status: "LINK_REQUIRED",
        email: "ada@example.com",
        auth: null,
      });
      expect(body.linkToken).toEqual(expect.any(String));
      expect(await ctx.prisma.userOAuthAccount.count()).toBe(0);
      // The link token isn't an access token.
      await methods(bearer(body.linkToken!)).expect(401);
      void ada;
    });

    it("never asks a Google-created account for a password it doesn't have", async () => {
      await signIn(googleToken("g-1", "grace@gmail.com")).expect(200);
      // Same email, but a different Google account.
      const res = await signIn(googleToken("g-2", "grace@gmail.com")).expect(
        409,
      );
      expect(res.body.error.code).toBe("GOOGLE_ACCOUNT_MISMATCH");
      expect(await ctx.prisma.userOAuthAccount.count()).toBe(1);
    });

    it("checks the nonce, email verification and configuration", async () => {
      await signIn(
        googleToken("g-1", "a@gmail.com", { nonce: "abc" }),
        "xyz",
      ).expect(401);
      const unverified = await signIn(
        googleToken("g-1", "a@gmail.com", { emailVerified: false }),
      ).expect(401);
      expect(unverified.body.error.code).toBe("GOOGLE_EMAIL_NOT_VERIFIED");
      const bad = await signIn("not-a-google-token").expect(401);
      expect(bad.body.error.code).toBe("INVALID_GOOGLE_TOKEN");
      await ctx.http().post("/auth/google").send({}).expect(400);

      google.configured = false;
      const off = await signIn(googleToken("g-1", "a@gmail.com")).expect(503);
      expect(off.body.error.code).toBe("GOOGLE_SIGN_IN_DISABLED");
      expect(await ctx.prisma.user.count()).toBe(0);
    });
  });

  describe("POST /auth/google/link-with-password", () => {
    let ada: RegisteredUser;
    let linkToken: string;

    beforeEach(async () => {
      ada = await registerUser(ctx, { email: "ada@example.com" });
      const res = await signIn(googleToken("g-ada", "ada@example.com"));
      linkToken = (res.body as SignInBody).data.linkToken!;
    });

    const link = (body: object) =>
      ctx.http().post("/auth/google/link-with-password").send(body);

    it("links Google after the account's password is confirmed", async () => {
      const res = await link({ linkToken, password: STRONG_PASSWORD }).expect(
        200,
      );
      expect(res.body.data.user.userId).toBe(ada.userId);

      const next = await signIn(googleToken("g-ada", "ada@example.com")).expect(
        200,
      );
      expect((next.body as SignInBody).data).toMatchObject({
        status: "SIGNED_IN",
        auth: { user: { userId: ada.userId } },
      });
      // The password still works too.
      await ctx
        .http()
        .post("/auth/login")
        .send({ email: "ada@example.com", password: STRONG_PASSWORD })
        .expect(200);
    });

    it("rejects a wrong password, and bad or reused-as-access tokens", async () => {
      await link({ linkToken, password: "Wrong-Password-99" }).expect(401);
      const bad = await link({
        linkToken: "nope",
        password: STRONG_PASSWORD,
      }).expect(401);
      expect(bad.body.error.code).toBe("INVALID_LINK_TOKEN");
      // An access token can't stand in for a link token.
      await link({ linkToken: ada.token, password: STRONG_PASSWORD }).expect(
        401,
      );
      expect(await ctx.prisma.userOAuthAccount.count()).toBe(0);
    });

    it("refuses when a different Google account is already linked", async () => {
      await ctx.prisma.userOAuthAccount.create({
        data: {
          provider: "GOOGLE",
          providerSubject: "g-other",
          userId: ada.userId,
        },
      });
      const res = await link({ linkToken, password: STRONG_PASSWORD }).expect(
        409,
      );
      expect(res.body.error.code).toBe("GOOGLE_ALREADY_LINKED");
    });
  });

  describe("linking while signed in", () => {
    const linkSignedIn = (user: RegisteredUser, idToken: string) =>
      ctx.http().post("/auth/google/link").set(user.auth).send({ idToken });

    it("links a Google account with the same email, idempotently", async () => {
      const ada = await registerUser(ctx, { email: "ada@example.com" });
      const res = await linkSignedIn(
        ada,
        googleToken("g-ada", "Ada@Example.com"),
      ).expect(200);
      expect((res.body as MethodsBody).data).toMatchObject({
        password: true,
        google: { linked: true, linkedAt: expect.any(String) },
      });
      await linkSignedIn(ada, googleToken("g-ada", "ada@example.com")).expect(
        200,
      );
      expect(await ctx.prisma.userOAuthAccount.count()).toBe(1);
    });

    it("rejects a Google account with a different email", async () => {
      const ada = await registerUser(ctx, { email: "ada@example.com" });
      const res = await linkSignedIn(
        ada,
        googleToken("g-x", "someone@gmail.com"),
      ).expect(409);
      expect(res.body.error.code).toBe("GOOGLE_EMAIL_MISMATCH");
    });

    it("rejects a Google account linked to another user", async () => {
      const ada = await registerUser(ctx, { email: "ada@example.com" });
      const bob = await registerUser(ctx, { email: "bob@example.com" });
      await linkSignedIn(
        ada,
        googleToken("g-shared", "ada@example.com"),
      ).expect(200);
      // Same Google account (sub), now presenting Bob's email.
      const res = await linkSignedIn(
        bob,
        googleToken("g-shared", "bob@example.com"),
      ).expect(409);
      expect(res.body.error.code).toBe("GOOGLE_ACCOUNT_IN_USE");
    });

    it("requires a signed-in user", async () => {
      await ctx
        .http()
        .post("/auth/google/link")
        .send({ idToken: googleToken("g", "a@b.co") })
        .expect(401);
    });
  });

  describe("disconnecting and passwords", () => {
    it("disconnects Google from an account with a password", async () => {
      const ada = await registerUser(ctx, { email: "ada@example.com" });
      await ctx
        .http()
        .post("/auth/google/link")
        .set(ada.auth)
        .send({ idToken: googleToken("g-ada", "ada@example.com") })
        .expect(200);
      const res = await ctx
        .http()
        .delete("/auth/google")
        .set(ada.auth)
        .expect(200);
      expect((res.body as MethodsBody).data.google).toEqual({
        linked: false,
        linkedAt: null,
      });
      await ctx.http().delete("/auth/google").set(ada.auth).expect(404);
    });

    it("keeps Google on a Google-only account until it has a password", async () => {
      const created = await signIn(googleToken("g-1", "grace@gmail.com"));
      const auth = bearer((created.body as SignInBody).data.auth!.accessToken);

      const refused = await ctx
        .http()
        .delete("/auth/google")
        .set(auth)
        .expect(409);
      expect(refused.body.error.code).toBe("GOOGLE_ONLY_SIGN_IN");

      // Google-only accounts can't log in with a password (none is set)...
      await ctx
        .http()
        .post("/auth/login")
        .send({ email: "grace@gmail.com", password: STRONG_PASSWORD })
        .expect(401);
      // ...until they add one.
      await ctx
        .http()
        .post("/auth/password")
        .set(auth)
        .send({ password: "short" })
        .expect(400);
      const set = await ctx
        .http()
        .post("/auth/password")
        .set(auth)
        .send({ password: STRONG_PASSWORD })
        .expect(200);
      expect((set.body as MethodsBody).data.password).toBe(true);
      await ctx
        .http()
        .post("/auth/password")
        .set(auth)
        .send({ password: STRONG_PASSWORD })
        .expect(409);
      await ctx
        .http()
        .post("/auth/login")
        .send({ email: "grace@gmail.com", password: STRONG_PASSWORD })
        .expect(200);
      await ctx.http().delete("/auth/google").set(auth).expect(200);
    });

    it("registering with a Google-only account's email is refused", async () => {
      await signIn(googleToken("g-1", "grace@gmail.com"));
      await ctx
        .http()
        .post("/auth/register")
        .send({
          email: "grace@gmail.com",
          password: STRONG_PASSWORD,
          firstName: "Mallory",
          lastName: "X",
        })
        .expect(409);
    });
  });
});
