/**
 * Turns receipt text (from OCR or typed in) into item lines. Pure, so it's
 * unit-tested; the API does the food matching.
 *
 * An item line ends with a price ("GV WHL MLK GAL   3.48 F"). Totals, tax,
 * payments, savings and store details are skipped. "2 @ 1.99" sets the
 * quantity of the item whose price is 2 × 1.99 (receipts print it above or
 * below the item), a printed UPC is kept for barcode matching, and repeated
 * lines are merged.
 */

export interface ReceiptItem {
  /** Stable id for React keys. */
  id: string;
  /** Item text as printed, without price, tax flags or codes. */
  text: string;
  /** A UPC/EAN printed on the line (11-14 digits). */
  code?: string;
  /** Count bought (weighed items count as 1). */
  quantity: number;
}

const PRICE_AT_END =
  /(-?\$?\s?\d{1,5}[.,]\s?\d{2})(\s*-)?(\s+[A-Z*]{1,2})*\s*$/i;
const MULTI_BUY = /^\s*(\d{1,3})\s*@\s*\$?\d+[.,]\d{2}/;
const QTY_PREFIX = /^\s*(\d{1,2})\s*[xX]\s+/;
/** Tax/flag codes printed next to prices (Walmart "F N", Target "NF"). */
const TAX_FLAGS = /(\s+(F|N|T|X|B|NF|NT|TF|FN|FT|TX))+\s*$/;
const WEIGHT_LINE = /\d+[.,]\d+\s*(lb|lbs|kg|oz)\b.*@/i;
const UPC = /(?:^|\s)(\d{11,14})(?=\s|$)/;
const OTHER_CODES = /\b\d{3}-\d{2}-\d{4}\b|\b\d{5,10}\b/g; // Target DPCI, PLUs, SKUs

/** Lines that aren't things you bought. */
const NOT_AN_ITEM = new RegExp(
  [
    "SUB\\s*TOTAL",
    "TOTAL",
    "\\bTAX",
    "BALANCE",
    "CHANGE\\s*DUE",
    "\\bCHANGE\\b",
    "\\bCASH\\b",
    "VISA",
    "MASTER\\s*CARD",
    "AMEX",
    "DISCOVER",
    "DEBIT",
    "CREDIT",
    "\\bEBT\\b",
    "TEND",
    "PAYMENT",
    "APPROVED",
    "\\bAUTH",
    "\\bREF\\b",
    "ACCOUNT",
    "SAVINGS",
    "YOU\\s*SAVED",
    "\\bSAVED\\b",
    "COUPON",
    "DISCOUNT",
    "PROMO",
    "REWARD",
    "POINTS",
    "\\bFUEL\\b",
    "BAG\\s*FEE",
    "\\bBAGS?\\b",
    "DEPOSIT",
    "\\bCRV\\b",
    "ITEMS?\\s*SOLD",
    "THANK",
    "\\bRETURN",
    "CASHIER",
    "REGISTER",
    "MANAGER",
    "SURVEY",
    "RECEIPT",
    "\\bPHONE\\b",
    "WWW\\.",
    "\\.COM\\b",
    "\\bST#",
    "\\bOP#",
    "\\bTR#",
    "\\bTE#",
  ].join("|"),
  "i",
);

function cleanText(text: string): string {
  return text
    .replace(OTHER_CODES, " ")
    .replace(/[|_~^`]+/g, " ") // OCR noise
    .replace(/\s+/g, " ")
    .trim();
}

const cents = (price: string) =>
  Math.round(Number(price.replace(/[$\s]/g, "").replace(",", ".")) * 100);

export function parseReceiptText(raw: string): ReceiptItem[] {
  const items: ReceiptItem[] = [];
  const byKey = new Map<string, ReceiptItem>();
  const priceOf = new Map<ReceiptItem, number>();
  let pending: { quantity: number; total: number } | null = null;

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    // "2 @ 1.99": belongs to the item priced 3.98, above or below.
    const multi = MULTI_BUY.exec(line);
    const after = line.replace(MULTI_BUY, "").replace(/\b(ea|each)\b/gi, "");
    if (multi && !/[A-Za-z]{2}/.test(after)) {
      const quantity = Number(multi[1]);
      const unit = /@\s*(\$?\d+[.,]\d{2})/.exec(line);
      const total = unit?.[1] ? cents(unit[1]) * quantity : NaN;
      const previous = items.at(-1);
      if (previous && priceOf.get(previous) === total) {
        previous.quantity = quantity;
        pending = null;
      } else {
        pending = { quantity, total };
      }
      continue;
    }
    // "1.32 lb @ 0.99 /lb": weight of the item above; keep quantity 1.
    if (
      WEIGHT_LINE.test(line) &&
      !PRICE_AT_END.test(line.split("@")[0] ?? "")
    ) {
      continue;
    }

    const price = PRICE_AT_END.exec(line);
    const amount = price?.[1];
    if (!price || !amount) continue;
    if (amount.trim().startsWith("-") || price[2]) continue; // discounts
    if (NOT_AN_ITEM.test(line)) continue;

    let rest = line.slice(0, price.index).replace(TAX_FLAGS, " ");
    let quantity = 1;
    if (pending) {
      quantity = pending.quantity;
      pending = null;
    }
    const qty = QTY_PREFIX.exec(rest) ?? MULTI_BUY.exec(rest);
    if (qty) {
      quantity = Number(qty[1]);
      rest = rest.replace(QTY_PREFIX, " ").replace(MULTI_BUY, " ");
    }
    const upc = UPC.exec(rest);
    const code = upc?.[1];
    if (code) rest = rest.replace(code, " ").replace(TAX_FLAGS, " ");
    const text = cleanText(rest);
    if ((text.match(/[A-Za-z]/g) ?? []).length < 2) continue;

    const key = `${text.toUpperCase()}|${code ?? ""}`;
    const existing = byKey.get(key);
    if (existing) {
      existing.quantity += quantity;
      continue;
    }
    const item: ReceiptItem = {
      id: `line-${items.length + 1}`,
      text,
      quantity,
      ...(code ? { code } : {}),
    };
    items.push(item);
    byKey.set(key, item);
    priceOf.set(item, cents(amount));
  }
  return items;
}
