/**
 * Exact decimal helpers for pantry quantities (the API stores DECIMAL(12,3)
 * and sends strings like "2.500"). Values are handled as integer thousandths
 * with BigInt, so 0.1 + 0.2 is exactly 0.3.
 */

const SCALE = 3;
const FACTOR = 10n ** BigInt(SCALE);
const DECIMAL_PATTERN = /^\d{1,9}(\.\d{1,3})?$/;

/** True for non-negative decimals the API accepts (≤ 9 integer digits, ≤ 3 decimals). */
export function isValidQuantity(value: string): boolean {
  return DECIMAL_PATTERN.test(value.trim());
}

export function toThousandths(value: string): bigint {
  const trimmed = value.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    throw new Error(`Not a non-negative decimal: ${value}`);
  }
  const [whole = "0", fraction = ""] = trimmed.split(".");
  const padded = (fraction + "000").slice(0, SCALE);
  return BigInt(whole) * FACTOR + BigInt(padded);
}

export function fromThousandths(value: bigint): string {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const whole = abs / FACTOR;
  const fraction = (abs % FACTOR).toString().padStart(SCALE, "0");
  return `${negative ? "-" : ""}${whole}.${fraction}`;
}

export function addQuantity(a: string, b: string): string {
  return fromThousandths(toThousandths(a) + toThousandths(b));
}

export function compareQuantity(a: string, b: string): number {
  const diff = toThousandths(a) - toThousandths(b);
  return diff === 0n ? 0 : diff < 0n ? -1 : 1;
}

/** "2.500" -> "2.5", "3.000" -> "3", "0.125" -> "0.125". */
export function formatQuantity(value: string): string {
  if (!value.includes(".")) return value;
  return value.replace(/0+$/, "").replace(/\.$/, "");
}

/** Low stock: one or fewer left (same rule as the original prototype). */
export function isLowStock(quantity: string): boolean {
  return compareQuantity(quantity, "1") <= 0;
}
