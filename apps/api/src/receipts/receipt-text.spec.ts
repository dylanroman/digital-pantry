import { expandReceiptText, receiptLineKey } from "./receipt-text.js";

describe("receiptLineKey", () => {
  it("normalizes case, punctuation, prices and item codes", () => {
    expect(receiptLineKey("gv whl mlk gal   3.48 F")).toBe("GV WHL MLK GAL");
    expect(receiptLineKey("VITAMIN D")).toBe("VITAMIN D");
    expect(receiptLineKey("007874235186 GV WHL MLK")).toBe("GV WHL MLK");
    expect(receiptLineKey("KRO 2% RF MLK")).toBe("KRO 2% RF MLK");
    expect(receiptLineKey("Ben & Jerry's")).toBe("BEN & JERRY S");
  });

  it("returns null when nothing is left", () => {
    expect(receiptLineKey("  3.48  ")).toBeNull();
    expect(receiptLineKey("0123456789")).toBeNull();
  });

  it("caps the key at 100 characters", () => {
    expect(receiptLineKey("A ".repeat(200))?.length).toBeLessThanOrEqual(100);
  });
});

describe("expandReceiptText", () => {
  it.each([
    ["GV WHL MLK GAL", "great value whole milk"],
    ["KRO 2% RF MLK HG", "kroger 2% reduced fat milk"],
    [
      "SMPL TRTH ORG LG BRWN EGGS 12CT",
      "simple truth organic large brown eggs",
    ],
    ["PRVT SEL SRDGH BRD", "private selection sourdough bread"],
    ["CHEERIOS 12OZ", "cheerios"],
    ["CHEERIOS 120Z", "cheerios"], // OCR read OZ as 0Z
    ["BNLS SKNLS CHKN BRST 2.13 LB", "boneless skinless chicken breast"],
  ])("%s -> %s", (line, expected) => {
    expect(expandReceiptText(line)).toBe(expected);
  });

  it("keeps unknown words", () => {
    expect(expandReceiptText("ZESTY QUINOA")).toBe("zesty quinoa");
  });
});
