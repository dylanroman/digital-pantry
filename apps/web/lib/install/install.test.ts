import { describe, expect, it } from "vitest";

import { deviceOf, isIos } from "./install";

describe("isIos", () => {
  it.each([
    ["iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", 5],
    ["iPad as a Mac", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5],
  ])("recognizes %s", (_name, userAgent, touchPoints) => {
    expect(isIos(userAgent, touchPoints)).toBe(true);
  });

  it.each([
    ["a Mac", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0],
    ["Android", "Mozilla/5.0 (Linux; Android 15; Pixel 9)", 5],
    ["Windows", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)", 10],
  ])("doesn't match %s", (_name, userAgent, touchPoints) => {
    expect(isIos(userAgent, touchPoints)).toBe(false);
  });
});

describe("deviceOf", () => {
  it.each([
    ["iphone", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", 5],
    ["iphone", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5],
    ["android", "Mozilla/5.0 (Linux; Android 15; Pixel 9)", 5],
    ["computer", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0],
    ["computer", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)", 10],
  ])("is %s for %s", (device, userAgent, touchPoints) => {
    expect(deviceOf(userAgent, touchPoints)).toBe(device);
  });
});
