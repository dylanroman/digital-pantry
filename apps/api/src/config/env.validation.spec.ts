import { parseCorsOrigins, validateEnv } from "./env.validation.js";

const SECRET = "a".repeat(48);
const BASE = {
  DATABASE_URL: "postgresql://u:p@localhost:5432/db",
  JWT_SECRET: SECRET,
};

describe("validateEnv", () => {
  it("applies defaults and converts types", () => {
    const env = validateEnv({
      ...BASE,
      PORT: "5000",
      SWAGGER_ENABLED: "false",
    });
    expect(env).toMatchObject({
      NODE_ENV: "development",
      PORT: 5000,
      JWT_EXPIRES_IN_SECONDS: 900,
      SWAGGER_ENABLED: false,
      TRUST_PROXY: false,
      AUTH_RATE_LIMIT_MAX: 10,
    });
  });

  it("requires DATABASE_URL and a long JWT_SECRET", () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL/);
    expect(() => validateEnv({ ...BASE, JWT_SECRET: "short" })).toThrow(
      /JWT_SECRET must be at least 32 characters/,
    );
    expect(() => validateEnv({ ...BASE, DATABASE_URL: "mysql://x" })).toThrow(
      /postgresql/,
    );
  });

  it("rejects invalid values without echoing them", () => {
    try {
      validateEnv({
        ...BASE,
        PORT: "99999",
        LOG_LEVEL: "loud",
        JWT_SECRET: "tiny-secret-value",
      });
      throw new Error("should have thrown");
    } catch (error) {
      const message = (error as Error).message;
      expect(message).toMatch(/PORT/);
      expect(message).toMatch(/LOG_LEVEL/);
      expect(message).not.toContain("tiny-secret-value");
    }
  });

  it("treats an empty FDC_API_KEY as not set", () => {
    expect(
      validateEnv({ ...BASE, FDC_API_KEY: "" }).FDC_API_KEY,
    ).toBeUndefined();
    expect(
      validateEnv({ ...BASE, FDC_API_KEY: "   " }).FDC_API_KEY,
    ).toBeUndefined();
    expect(validateEnv({ ...BASE, FDC_API_KEY: "abc" }).FDC_API_KEY).toBe(
      "abc",
    );
  });

  it("refuses the example secret in production", () => {
    expect(() =>
      validateEnv({
        ...BASE,
        NODE_ENV: "production",
        JWT_SECRET: "change-me-to-a-long-random-secret-at-least-32-chars",
      }),
    ).toThrow(/example value/);
  });
});

describe("parseCorsOrigins", () => {
  it("splits and trims", () => {
    expect(parseCorsOrigins("http://a.test, http://b.test ,")).toEqual([
      "http://a.test",
      "http://b.test",
    ]);
    expect(parseCorsOrigins("*")).toBe("*");
  });
});
