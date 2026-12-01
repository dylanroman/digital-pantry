import { JwtService } from "@nestjs/jwt";

import {
  createTestApp,
  registerUser,
  resetDatabase,
  STRONG_PASSWORD,
  TestContext,
} from "./utils/test-app.js";

describe("Auth & users (e2e)", () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe("POST /auth/register", () => {
    it("creates User and UserAuth with the same UUID and an argon2id hash", async () => {
      const res = await ctx
        .http()
        .post("/auth/register")
        .send({
          email: "  Ada.Lovelace@Example.COM ",
          password: STRONG_PASSWORD,
          firstName: " Ada ",
          lastName: "Lovelace",
        })
        .expect(201);

      const { data } = res.body;
      expect(res.body.success).toBe(true);
      expect(data.tokenType).toBe("Bearer");
      expect(data.expiresIn).toBe(900);
      expect(typeof data.accessToken).toBe("string");
      expect(data.user).toEqual({
        userId: expect.any(String),
        email: "ada.lovelace@example.com",
        firstName: "Ada",
        lastName: "Lovelace",
        createdAt: expect.any(String),
      });
      expect(JSON.stringify(res.body)).not.toMatch(/password/i);

      const user = await ctx.prisma.user.findUnique({
        where: { userId: data.user.userId },
        include: { auth: { include: { password: true } } },
      });
      expect(user?.auth?.userId).toBe(data.user.userId);
      expect(user?.auth?.email).toBe("ada.lovelace@example.com");
      expect(user?.auth?.password?.passwordHash).toMatch(
        /^\$argon2id\$v=19\$m=19456,p=1,t=2\$/,
      );
      expect(user?.auth?.password?.passwordHash).not.toContain(STRONG_PASSWORD);
    });

    it("rejects a duplicate email regardless of case with 409", async () => {
      await registerUser(ctx, { email: "dup@example.com" });
      const res = await ctx
        .http()
        .post("/auth/register")
        .send({
          email: "DUP@example.com",
          password: STRONG_PASSWORD,
          firstName: "Dup",
          lastName: "User",
        })
        .expect(409);
      expect(res.body.error).toMatchObject({
        code: "CONFLICT",
        message: "An account with this email already exists",
      });
      expect(await ctx.prisma.userAuth.count()).toBe(1);
      expect(await ctx.prisma.user.count()).toBe(1);
    });

    it.each([
      ["too short", "Short-1a"],
      ["no uppercase", "correct-horse-42"],
      ["no lowercase", "CORRECT-HORSE-42"],
      ["no number", "Correct-Horse-xx"],
      ["no symbol", "CorrectHorse42x"],
      ["too long", `Aa1!${"x".repeat(130)}`],
    ])(
      "rejects a weak password (%s) with VALIDATION_ERROR",
      async (_label, password) => {
        const res = await ctx
          .http()
          .post("/auth/register")
          .send({
            email: "weak@example.com",
            password,
            firstName: "W",
            lastName: "P",
          })
          .expect(400);
        expect(res.body.error.code).toBe("VALIDATION_ERROR");
        expect(res.body.error.details).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ field: "password" }),
          ]),
        );
      },
    );

    it("reports every invalid field and rejects unknown fields", async () => {
      const res = await ctx
        .http()
        .post("/auth/register")
        .send({
          email: "not-an-email",
          password: STRONG_PASSWORD,
          isAdmin: true,
        })
        .expect(400);
      const fields = res.body.error.details.map(
        (d: { field: string }) => d.field,
      );
      expect(fields).toEqual(
        expect.arrayContaining(["email", "firstName", "lastName", "isAdmin"]),
      );
    });
  });

  describe("POST /auth/login", () => {
    it("returns a token for valid credentials (email is case-insensitive)", async () => {
      const user = await registerUser(ctx, { email: "login@example.com" });
      const res = await ctx
        .http()
        .post("/auth/login")
        .send({ email: "LOGIN@example.com", password: STRONG_PASSWORD })
        .expect(200);
      expect(res.body.data.user.userId).toBe(user.userId);
      expect(typeof res.body.data.accessToken).toBe("string");
    });

    it("returns the same 401 for a wrong password and an unknown email", async () => {
      await registerUser(ctx, { email: "login@example.com" });
      const wrong = await ctx
        .http()
        .post("/auth/login")
        .send({ email: "login@example.com", password: "Wrong-Password-1" })
        .expect(401);
      const unknown = await ctx
        .http()
        .post("/auth/login")
        .send({ email: "nobody@example.com", password: STRONG_PASSWORD })
        .expect(401);
      expect(wrong.body.error.message).toBe("Invalid email or password");
      expect(unknown.body.error.message).toBe(wrong.body.error.message);
    });

    it("validates the login body", async () => {
      const res = await ctx.http().post("/auth/login").send({}).expect(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    });
  });

  describe("JWT authentication", () => {
    it("GET /auth/me returns the caller for a valid token", async () => {
      const user = await registerUser(ctx);
      const res = await ctx.http().get("/auth/me").set(user.auth).expect(200);
      expect(res.body.data.userId).toBe(user.userId);
      expect(res.body.data).not.toHaveProperty("passwordHash");
    });

    it.each([
      ["no header", undefined],
      ["wrong scheme", "Basic abc"],
      ["garbage token", "Bearer not-a-jwt"],
    ])("returns 401 with %s", async (_label, header) => {
      const req = ctx.http().get("/auth/me");
      if (header) req.set("Authorization", header);
      const res = await req.expect(401);
      expect(res.body.error.code).toBe("UNAUTHORIZED");
    });

    it("rejects tokens signed with another secret, expired, or for the wrong audience", async () => {
      const user = await registerUser(ctx);
      const jwt = ctx.app.get(JwtService);
      const { sessionId: sid } = await ctx.prisma.userSession.findFirstOrThrow({
        where: { userId: user.userId },
      });
      const payload = { sub: user.userId, sid };
      // Only what each case changes makes it fail.
      const good = await jwt.signAsync(payload);
      await ctx
        .http()
        .get("/auth/me")
        .set("Authorization", `Bearer ${good}`)
        .expect(200);

      const forged = await new JwtService({
        secret: "x".repeat(40),
      }).signAsync(payload, {
        issuer: "digital-pantry-api",
        audience: "digital-pantry-clients",
      });
      const expired = await jwt.signAsync(payload, { expiresIn: -10 });
      const wrongAudience = await jwt.signAsync(payload, {
        audience: "other-app",
      });

      for (const token of [forged, expired, wrongAudience]) {
        await ctx
          .http()
          .get("/auth/me")
          .set("Authorization", `Bearer ${token}`)
          .expect(401);
      }
    });

    it("rejects a valid token once the user no longer exists", async () => {
      const user = await registerUser(ctx);
      await ctx.prisma.user.delete({ where: { userId: user.userId } });
      await ctx.http().get("/auth/me").set(user.auth).expect(401);
    });
  });

  describe("sessions", () => {
    const me = (auth: { Authorization: string }) =>
      ctx.http().get("/auth/me").set(auth);
    const login = async (email: string) => {
      const res = await ctx
        .http()
        .post("/auth/login")
        .send({ email, password: STRONG_PASSWORD })
        .expect(200);
      const { data } = res.body as { data: { accessToken: string } };
      return { Authorization: `Bearer ${data.accessToken}` };
    };

    it("logging out ends that session only", async () => {
      const user = await registerUser(ctx);
      const other = await login(user.email);
      await ctx.http().post("/auth/logout").set(user.auth).expect(204);
      await me(user.auth).expect(401);
      await ctx.http().post("/auth/logout").set(user.auth).expect(401);
      await me(other).expect(200);
      await ctx.http().post("/auth/logout").expect(401);
    });

    it("logging out everywhere ends all of the user's sessions", async () => {
      const user = await registerUser(ctx);
      const other = await login(user.email);
      const someoneElse = await registerUser(ctx);
      await ctx.http().post("/auth/logout-all").set(other).expect(204);
      await me(user.auth).expect(401);
      await me(other).expect(401);
      await me(someoneElse.auth).expect(200);
      await me(await login(user.email)).expect(200);
    });

    it("rejects an ended, expired or someone else's session", async () => {
      const user = await registerUser(ctx);
      const other = await registerUser(ctx);
      const jwt = ctx.app.get(JwtService);
      const { sessionId } = await ctx.prisma.userSession.findFirstOrThrow({
        where: { userId: other.userId },
      });
      const stolen = await jwt.signAsync({ sub: user.userId, sid: sessionId });
      await me({ Authorization: `Bearer ${stolen}` }).expect(401);
      const old = await jwt.signAsync({ sub: user.userId });
      await me({ Authorization: `Bearer ${old}` }).expect(401);

      await ctx.prisma.userSession.updateMany({
        where: { userId: user.userId },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await me(user.auth).expect(401);
      // The next login clears it away.
      await login(user.email);
      expect(
        await ctx.prisma.userSession.count({ where: { userId: user.userId } }),
      ).toBe(1);
    });
  });

  describe("/users/me", () => {
    it("GET returns only the caller's own profile", async () => {
      const alice = await registerUser(ctx, { firstName: "Alice" });
      await registerUser(ctx, { firstName: "Bob" });
      const res = await ctx.http().get("/users/me").set(alice.auth).expect(200);
      expect(res.body.data).toMatchObject({
        userId: alice.userId,
        firstName: "Alice",
      });
    });

    it("PATCH updates names", async () => {
      const user = await registerUser(ctx);
      const res = await ctx
        .http()
        .patch("/users/me")
        .set(user.auth)
        .send({ firstName: "Grace", lastName: "Hopper" })
        .expect(200);
      expect(res.body.data).toMatchObject({
        firstName: "Grace",
        lastName: "Hopper",
      });
    });

    it("PATCH rejects an empty body, blank names, and non-editable fields", async () => {
      const user = await registerUser(ctx);
      await ctx.http().patch("/users/me").set(user.auth).send({}).expect(400);
      await ctx
        .http()
        .patch("/users/me")
        .set(user.auth)
        .send({ firstName: "   " })
        .expect(400);
      const res = await ctx
        .http()
        .patch("/users/me")
        .set(user.auth)
        .send({ email: "new@example.com", userId: user.userId })
        .expect(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    });

    it("requires authentication", async () => {
      await ctx.http().get("/users/me").expect(401);
      await ctx.http().patch("/users/me").send({ firstName: "X" }).expect(401);
    });
  });
});
