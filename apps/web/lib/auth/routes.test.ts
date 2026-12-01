import { describe, expect, it } from "vitest";

import { getProxyRedirect, HOME_PATH, safeNextPath } from "./routes";

describe("safeNextPath", () => {
  it("keeps same-site relative paths", () => {
    expect(safeNextPath("/pantries/abc?x=1")).toBe("/pantries/abc?x=1");
    expect(safeNextPath("/foods")).toBe("/foods");
  });

  it.each([
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "javascript:alert(1)",
    "",
    "/login",
    "/signup?next=/x",
  ])("falls back to the home page for %s", (next) => {
    expect(safeNextPath(next)).toBe(HOME_PATH);
  });

  it("handles missing values", () => {
    expect(safeNextPath(null)).toBe(HOME_PATH);
    expect(safeNextPath(undefined)).toBe(HOME_PATH);
  });
});

describe("getProxyRedirect", () => {
  it("routes the root by session", () => {
    expect(getProxyRedirect("/", "", true)).toBe("/pantries");
    expect(getProxyRedirect("/", "", false)).toBe("/login");
  });

  it("sends signed-out users to login with a return path", () => {
    expect(getProxyRedirect("/pantries/123", "?tab=1", false)).toBe(
      "/login?next=%2Fpantries%2F123%3Ftab%3D1",
    );
  });

  it("keeps signed-in users out of the auth pages", () => {
    expect(getProxyRedirect("/login", "", true)).toBe("/pantries");
    expect(getProxyRedirect("/signup", "", true)).toBe("/pantries");
  });

  it("leaves the admin pages to their own login", () => {
    for (const hasSession of [true, false]) {
      expect(getProxyRedirect("/admin", "", hasSession)).toBeNull();
      expect(getProxyRedirect("/admin/login", "", hasSession)).toBeNull();
    }
    expect(getProxyRedirect("/administrator", "", false)).toContain("/login");
  });

  it("lets requests through otherwise", () => {
    expect(getProxyRedirect("/login", "", false)).toBeNull();
    expect(getProxyRedirect("/auth/expired", "", false)).toBeNull();
    expect(getProxyRedirect("/foods", "", true)).toBeNull();
  });
});
