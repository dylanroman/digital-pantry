import { MAX_FAILED_LOGINS } from "../src/auth/login-attempts.service.js";
import { RATE_LIMIT_OPTIONS } from "../src/common/rate-limit/rate-limit.js";
import {
  createTestApp,
  registerUser,
  resetDatabase,
  STRONG_PASSWORD,
  TestContext,
} from "./utils/test-app.js";

describe("Auth rate limiting (e2e)", () => {
  let ctx: TestContext;

  beforeAll(async () => {
    // Same limiter as production, with a limit small enough to hit in a test.
    ctx = await createTestApp((builder) =>
      builder.overrideProvider(RATE_LIMIT_OPTIONS).useValue({
        default: { ttl: 60_000, limit: 3 },
        errorMessage: "Too many attempts, please try again later",
      }),
    );
    await resetDatabase(ctx.prisma);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("returns 429 after too many login attempts, without affecting other routes", async () => {
    const attempt = () =>
      ctx
        .http()
        .post("/auth/login")
        .send({ email: "nobody@example.com", password: "Wrong-Password-1" });

    for (let i = 0; i < 3; i++) await attempt().expect(401);
    const res = await attempt().expect(429);
    expect(res.body.error).toMatchObject({
      code: "TOO_MANY_REQUESTS",
      message: "Too many attempts, please try again later",
    });
    expect(res.headers["retry-after"]).toBeDefined();

    // Only register/login are throttled.
    await ctx.http().get("/health").expect(200);
  });
});

describe("Rate limits across clients and instances (e2e)", () => {
  const WEB_SECRET = "web-secret-that-is-at-least-32-characters";
  let first: TestContext;
  let second: TestContext;

  beforeAll(async () => {
    const create = () =>
      createTestApp((builder) =>
        builder.overrideProvider(RATE_LIMIT_OPTIONS).useValue({
          default: { ttl: 60_000, limit: 3 },
          webSecret: WEB_SECRET,
        }),
      );
    first = await create();
    second = await create();
  });

  beforeEach(async () => {
    await resetDatabase(first.prisma);
  });

  afterAll(async () => {
    await first.close();
    await second.close();
  });

  const attempt = (
    ctx: TestContext,
    headers: Record<string, string> = {},
    email = "nobody@example.com",
  ) =>
    ctx
      .http()
      .post("/auth/login")
      .set(headers)
      .send({ email, password: "Wrong-Password-1" });
  const from = (ip: string, secret = WEB_SECRET) => ({
    "X-Client-IP": ip,
    "X-Web-Api-Secret": secret,
  });

  it("counts requests to every instance together", async () => {
    await attempt(first).expect(401);
    await attempt(second).expect(401);
    const res = await attempt(first).expect(401);
    expect(res.headers["x-ratelimit-remaining"]).toBe("0");
    await attempt(second).expect(429);
  });

  it("counts every one of many requests at once", async () => {
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) => attempt(i % 2 ? first : second)),
    );
    expect(results.filter((r) => r.status === 429)).toHaveLength(7);
  });

  it("starts again when the window is over", async () => {
    for (let i = 0; i < 4; i++) await attempt(first);
    await attempt(first).expect(429);
    await first.prisma.rateLimitWindow.updateMany({
      data: { resetsAt: new Date(Date.now() - 1000) },
    });
    const res = await attempt(first).expect(401);
    expect(res.headers["x-ratelimit-remaining"]).toBe("2");
  });

  it("limits web visitors separately, by the IP the web server sends", async () => {
    for (let i = 0; i < 3; i++) {
      await attempt(first, from("198.51.100.1")).expect(401);
    }
    await attempt(first, from("198.51.100.1")).expect(429);
    await attempt(first, from("198.51.100.2")).expect(401);
  });

  it("ignores IPs sent without the secret", async () => {
    for (let i = 0; i < 3; i++) {
      await attempt(first, from(`198.51.100.${i}`, "wrong")).expect(401);
    }
    await attempt(first, { "X-Client-IP": "198.51.100.9" }).expect(429);
  });

  it("stores neither IPs nor emails", async () => {
    await attempt(first, from("198.51.100.1"), "ada@example.com").expect(401);
    const rows = await first.prisma.rateLimitWindow.findMany();
    expect(rows).toHaveLength(2);
    expect(JSON.stringify(rows)).not.toMatch(/198\.51|ada|login/i);
  });

  describe("failed logins for one email", () => {
    let ip = 0;
    // A different IP every time, so only the email's limit applies.
    const guess = (email: string, password = "Wrong-Password-1") =>
      first
        .http()
        .post("/auth/login")
        .set(from(`203.0.113.${++ip % 250}`))
        .send({ email, password });

    it("makes the email wait, whether or not it has an account", async () => {
      const user = await registerUser(first);
      const other = await registerUser(first);
      for (const email of [user.email, "nobody@example.com"]) {
        for (let i = 0; i < MAX_FAILED_LOGINS; i++) {
          await guess(email).expect(401);
        }
        const res = await guess(email.toUpperCase()).expect(429);
        expect(res.body.error).toMatchObject({
          code: "TOO_MANY_FAILED_LOGINS",
          message:
            "Too many failed logins for this email. Try again in 15 minutes.",
        });
        expect(Number(res.headers["retry-after"])).toBeGreaterThan(800);
      }
      // Even with the right password; other emails aren't affected.
      await guess(user.email, STRONG_PASSWORD).expect(429);
      await guess(other.email, STRONG_PASSWORD).expect(200);
    });

    it("forgets the failures after a successful login", async () => {
      const user = await registerUser(first);
      for (let i = 0; i < MAX_FAILED_LOGINS - 1; i++) {
        await guess(user.email).expect(401);
      }
      await guess(user.email, STRONG_PASSWORD).expect(200);
      await guess(user.email).expect(401);
      await guess(user.email, STRONG_PASSWORD).expect(200);
    });
  });
});
