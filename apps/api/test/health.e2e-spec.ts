import { createTestApp, TestContext } from "./utils/test-app.js";

describe("Health & HTTP behaviour (e2e)", () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("GET /health is public and reports the database as up", async () => {
    const res = await ctx.http().get("/health").expect(200);
    expect(res.body).toMatchObject({
      success: true,
      data: { status: "ok", database: "up" },
    });
  });

  it("returns the error envelope for unknown routes", async () => {
    const res = await ctx.http().get("/does-not-exist").expect(404);
    expect(res.body).toMatchObject({
      success: false,
      error: { statusCode: 404, code: "NOT_FOUND", path: "/does-not-exist" },
    });
    expect(typeof res.body.error.requestId).toBe("string");
    expect(typeof res.body.error.timestamp).toBe("string");
  });

  it("echoes a valid X-Request-Id header", async () => {
    const res = await ctx
      .http()
      .get("/health")
      .set("X-Request-Id", "req-123")
      .expect(200);
    expect(res.headers["x-request-id"]).toBe("req-123");
  });

  it("rejects malformed JSON with 400 and a request id", async () => {
    const res = await ctx
      .http()
      .post("/auth/login")
      .set("Content-Type", "application/json")
      .send("{bad json")
      .expect(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.requestId).not.toBe("");
  });

  it("rejects bodies over the 100 kB limit with 413", async () => {
    const res = await ctx
      .http()
      .post("/auth/login")
      .send({ email: "a@example.com", password: "x".repeat(200_000) })
      .expect(413);
    expect(res.body.error.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("sends CORS headers for allowed origins only", async () => {
    const allowed = await ctx
      .http()
      .get("/health")
      .set("Origin", "http://localhost:3000")
      .expect(200);
    expect(allowed.headers["access-control-allow-origin"]).toBe(
      "http://localhost:3000",
    );

    const denied = await ctx
      .http()
      .get("/health")
      .set("Origin", "https://evil.example")
      .expect(200);
    expect(denied.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("sets security headers and hides x-powered-by", async () => {
    const res = await ctx.http().get("/health").expect(200);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });

  it("serves the OpenAPI document", async () => {
    const res = await ctx.http().get("/docs-json").expect(200);
    expect(res.body.info.title).toBe("Digital Pantry API");
    expect(Object.keys(res.body.paths)).toEqual(
      expect.arrayContaining([
        "/auth/register",
        "/pantries/{pantryId}/foods/{foodId}/consume",
        "/invites/{pantryId}/{userId}",
      ]),
    );
  });
});
