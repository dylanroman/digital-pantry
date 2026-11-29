import { decimalToString, toDecimal } from "./decimal.js";

describe("decimal utils", () => {
  it("serializes decimals with the column scale", () => {
    expect(decimalToString("2.5", 3)).toBe("2.500");
    expect(decimalToString(0, 3)).toBe("0.000");
    expect(decimalToString("123456789.125", 3)).toBe("123456789.125");
  });

  it("does arithmetic without floating point drift", () => {
    expect(toDecimal("0.1").plus("0.2").toFixed(3)).toBe("0.300");
  });
});
