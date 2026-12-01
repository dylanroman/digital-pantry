import { afterEach, describe, expect, it, vi } from "vitest";

import { visitorHeaders, visitorIp } from "./visitor";

const incoming = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(incoming.headers),
}));

afterEach(() => vi.unstubAllEnvs());

describe("visitorIp", () => {
  const headers = new Headers({
    "x-forwarded-for": "1.1.1.1, 198.51.100.7",
    "x-vercel-forwarded-for": "203.0.113.9",
  });

  it("uses Vercel's header on Vercel only", () => {
    expect(visitorIp(headers, true)).toBe("203.0.113.9");
    expect(visitorIp(headers, false)).toBe("198.51.100.7");
  });

  it("is undefined when nothing says", () => {
    expect(visitorIp(new Headers(), true)).toBeUndefined();
    expect(
      visitorIp(new Headers({ "x-forwarded-for": "" }), false),
    ).toBeUndefined();
  });
});

describe("visitorHeaders", () => {
  it("sends the visitor's IP with the secret", async () => {
    incoming.headers = new Headers({ "x-forwarded-for": "198.51.100.7" });
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("WEB_API_SECRET", "s3cret");
    expect(await visitorHeaders()).toEqual({
      "X-Client-IP": "198.51.100.7",
      "X-Web-Api-Secret": "s3cret",
    });
  });

  it("sends nothing without a secret", async () => {
    vi.stubEnv("WEB_API_SECRET", "");
    expect(await visitorHeaders()).toEqual({});
  });
});
