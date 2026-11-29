import { RATE_LIMIT_OPTIONS } from "../src/common/rate-limit/rate-limit.js";
import { createTestApp, resetDatabase, TestContext } from "./utils/test-app.js";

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
