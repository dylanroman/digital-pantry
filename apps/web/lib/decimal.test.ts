import { describe, expect, it } from "vitest";

import {
  addQuantity,
  compareQuantity,
  formatQuantity,
  fromThousandths,
  isLowStock,
  isValidQuantity,
  toThousandths,
} from "./decimal";

describe("quantity decimals", () => {
  it("adds exactly (no floating point drift)", () => {
    expect(addQuantity("0.1", "0.2")).toBe("0.300");
    expect(addQuantity("2.500", "1")).toBe("3.500");
    expect(addQuantity("999999998.999", "1")).toBe("999999999.999");
  });

  it("round-trips thousandths", () => {
    expect(toThousandths("2.5")).toBe(2500n);
    expect(toThousandths("0.001")).toBe(1n);
    expect(fromThousandths(1234567n)).toBe("1234.567");
    expect(() => toThousandths("-1")).toThrow();
    expect(() => toThousandths("abc")).toThrow();
  });

  it("compares", () => {
    expect(compareQuantity("1.000", "1")).toBe(0);
    expect(compareQuantity("0.999", "1")).toBe(-1);
    expect(compareQuantity("10", "9.5")).toBe(1);
  });

  it("formats without trailing zeros", () => {
    expect(formatQuantity("2.500")).toBe("2.5");
    expect(formatQuantity("3.000")).toBe("3");
    expect(formatQuantity("0.125")).toBe("0.125");
    expect(formatQuantity("40")).toBe("40");
  });

  it.each(["0", "1", "2.5", "0.125", "123456789.999"])("accepts %s", (v) => {
    expect(isValidQuantity(v)).toBe(true);
  });

  it.each(["", "-1", "1.2345", "1e3", "abc", "1234567890", ".5"])(
    "rejects %s",
    (v) => {
      expect(isValidQuantity(v)).toBe(false);
    },
  );

  it("flags low stock at one or fewer", () => {
    expect(isLowStock("1.000")).toBe(true);
    expect(isLowStock("0")).toBe(true);
    expect(isLowStock("1.001")).toBe(false);
  });
});
