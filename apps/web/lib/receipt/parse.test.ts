import { describe, expect, it } from "vitest";

import { parseReceiptText } from "./parse";

const items = (text: string) =>
  parseReceiptText(text).map(({ text, code, quantity }) => ({
    text,
    quantity,
    ...(code ? { code } : {}),
  }));

describe("parseReceiptText", () => {
  it("reads a Ralphs/Kroger-style receipt", () => {
    const receipt = `
      RALPHS
      1234 MAIN ST  LOS ANGELES CA
      (555) 123-4567
      KRO 2% RF MLK HG          2.99 F
      SMPL TRTH ORG LG BRWN EGGS 5.49 F
      PRVT SEL SRDGH BRD        4.29 F
      2 @ 1.99
      CHEERIOS 12OZ             3.98 F
      SC  RALPHS REWARDS SAVINGS  1.00-
      BANANAS
      1.32 lb @ 0.59 /lb
      WT       BANANAS          0.78 F
      **** BALANCE             17.53
      TAX                       0.00
      VISA                     17.53
      CHANGE                    0.00
      TOTAL NUMBER OF ITEMS SOLD = 6
    `;
    expect(items(receipt)).toEqual([
      { text: "KRO 2% RF MLK HG", quantity: 1 },
      { text: "SMPL TRTH ORG LG BRWN EGGS", quantity: 1 },
      { text: "PRVT SEL SRDGH BRD", quantity: 1 },
      { text: "CHEERIOS 12OZ", quantity: 2 },
      { text: "WT BANANAS", quantity: 1 },
    ]);
  });

  it("reads a Walmart-style receipt with UPCs", () => {
    const receipt = `
      GV WHL MLK GAL  007874235186 F   3.48 N
      BNLS SKNLS CHKN 026825000000 F  11.42 N
      GV WHL MLK GAL  007874235186 F   3.48 N
      SUBTOTAL                        18.38
      TAX 1  7.250 %                   0.00
      TOTAL                           18.38
      DEBIT TEND                      18.38
    `;
    expect(items(receipt)).toEqual([
      { text: "GV WHL MLK GAL", code: "007874235186", quantity: 2 },
      { text: "BNLS SKNLS CHKN", code: "026825000000", quantity: 1 },
    ]);
  });

  it("reads a Target-style receipt and drops item numbers", () => {
    const receipt = `
      GROCERY
      212020453  GG WHOLE MILK  NF   $3.29
      071010002  MP CHEERIOS    NF   $2.00
      2 @ $1.00 ea
      284030555  GG BANANAS     NF   $2.00
      SUBTOTAL                       $9.48
      T = CA TAX 0.00000 on $0.00    $0.00
      TOTAL                          $9.48
    `;
    expect(items(receipt)).toEqual([
      { text: "GG WHOLE MILK", quantity: 1 },
      { text: "MP CHEERIOS", quantity: 2 },
      { text: "GG BANANAS", quantity: 1 },
    ]);
  });

  it("accepts typed lines with an optional price and count", () => {
    expect(items("3 x Greek yogurt 4.50\nmilk 2,99\n")).toEqual([
      { text: "Greek yogurt", quantity: 3 },
      { text: "milk", quantity: 1 },
    ]);
  });

  it("ignores lines without a price or letters", () => {
    expect(items("HELLO\n12345 6.00\n\n")).toEqual([]);
  });
});
