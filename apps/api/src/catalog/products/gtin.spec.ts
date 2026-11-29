import {
  barcodeCandidates,
  expandUpcE,
  gs1CheckDigit,
  hasValidCheckDigit,
  toGtin14,
} from "./gtin.js";

describe("gtin", () => {
  it("computes GS1 check digits", () => {
    expect(gs1CheckDigit("01600027526")).toBe(3); // Cheerios UPC-A 016000275263
    expect(gs1CheckDigit("400638133393")).toBe(1); // EAN-13 4006381333931
    expect(hasValidCheckDigit("016000275263")).toBe(true);
    expect(hasValidCheckDigit("016000275264")).toBe(false);
    expect(hasValidCheckDigit("abc")).toBe(false);
  });

  it("normalizes to 14 digits", () => {
    expect(toGtin14("016000275263")).toBe("00016000275263");
    expect(toGtin14("00016000275263")).toBe("00016000275263");
    expect(toGtin14(" 0 1600-0275263 ")).toBe("00016000275263");
    expect(toGtin14("000")).toBeNull();
    expect(toGtin14("123456789012345")).toBeNull();
  });

  it("expands UPC-E codes", () => {
    expect(expandUpcE("04252614")).toBe("042100005264");
    expect(expandUpcE("01234505")).toBe("012000003455");
    expect(expandUpcE("01234504")).toBeNull(); // bad check digit
    expect(expandUpcE("21234505")).toBeNull(); // number system 2
  });

  it("lists the forms a code may be stored as", () => {
    expect(barcodeCandidates("016000275263")).toEqual(["00016000275263"]);
    expect(barcodeCandidates("04252614")).toEqual([
      "00000004252614",
      "00042100005264",
    ]);
    // Printed without its check digit (11 digits): append it.
    expect(barcodeCandidates("01600027526")).toEqual([
      "00001600027526",
      "00016000275263",
    ]);
    expect(
      barcodeCandidates("016000275263", { missingCheckDigit: true }),
    ).toEqual(["00016000275263", "00160002752632"]);
    expect(barcodeCandidates("12345")).toEqual([]);
    expect(barcodeCandidates("not a code")).toEqual([]);
  });
});
