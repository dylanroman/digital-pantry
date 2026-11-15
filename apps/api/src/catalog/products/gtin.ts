/**
 * Barcode helpers. USDA FoodData Central stores a branded food's barcode in
 * `gtin_upc` with inconsistent padding (UPC-A, EAN-13, GTIN-14, and a few
 * UPC-E or EAN-8 codes). We store every barcode as a 14-digit GTIN: UPC-A
 * 012345678905 -> 00012345678905.
 */

const MAX_GTIN_LENGTH = 14;

/** GS1 check digit for `body` (all digits except the check digit). */
export function gs1CheckDigit(body: string): number {
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    const digit = body.charCodeAt(body.length - 1 - i) - 48;
    sum += digit * (i % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

export function hasValidCheckDigit(code: string): boolean {
  if (!/^\d{2,14}$/.test(code)) return false;
  return gs1CheckDigit(code.slice(0, -1)) === Number(code.slice(-1));
}

/** Digits only, zero-padded to 14; null if there are none or too many. */
export function toGtin14(raw: string): string | null {
  const digits = raw.replace(/\D/g, "").replace(/^0+/, "");
  if (!digits || digits.length > MAX_GTIN_LENGTH) return null;
  return digits.padStart(MAX_GTIN_LENGTH, "0");
}

/**
 * Expands an 8-digit UPC-E code (number system 0 or 1) to its 12-digit UPC-A
 * form. Returns null if it isn't a valid UPC-E code.
 */
export function expandUpcE(code: string): string | null {
  if (!/^[01]\d{7}$/.test(code)) return null;
  const ns = code[0];
  const d = code.slice(1, 7);
  const check = code[7];
  const last = Number(d[5]);
  let body: string;
  if (last <= 2) body = `${d[0]}${d[1]}${last}0000${d[2]}${d[3]}${d[4]}`;
  else if (last === 3) body = `${d[0]}${d[1]}${d[2]}00000${d[3]}${d[4]}`;
  else if (last === 4) body = `${d[0]}${d[1]}${d[2]}${d[3]}00000${d[4]}`;
  else body = `${d.slice(0, 5)}0000${last}`;
  const upcA = `${ns}${body}${check}`;
  return hasValidCheckDigit(upcA) ? upcA : null;
}

export interface BarcodeCandidateOptions {
  /**
   * Also try the code with a check digit appended. Some receipts (e.g.
   * Walmart) print the UPC without its check digit.
   */
  missingCheckDigit?: boolean;
}

/**
 * GTIN-14 values a scanned or printed code might be stored as. The code
 * itself always comes first.
 */
export function barcodeCandidates(
  raw: string,
  options: BarcodeCandidateOptions = {},
): string[] {
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 6 || digits.length > MAX_GTIN_LENGTH) return [];

  const candidates = new Set<string>();
  const add = (code: string | null) => {
    const gtin = code ? toGtin14(code) : null;
    if (gtin) candidates.add(gtin);
  };

  add(digits);
  const upcA = digits.length === 8 ? expandUpcE(digits) : null;
  add(upcA);
  const valid = hasValidCheckDigit(digits) || upcA !== null;
  if (
    (options.missingCheckDigit || !valid) &&
    digits.length < MAX_GTIN_LENGTH
  ) {
    add(`${digits}${gs1CheckDigit(digits)}`);
  }
  return [...candidates];
}
