import { Prisma } from "../../generated/prisma/client.js";

export type DecimalLike = Prisma.Decimal | string | number;

/**
 * Decimals are serialized as strings so no precision is lost in JSON.
 * `scale` pads to the column's scale (e.g. quantity is DECIMAL(12,3) -> "2.500").
 */
export function decimalToString(value: DecimalLike, scale: number): string {
  return new Prisma.Decimal(value).toFixed(scale);
}

export function toDecimal(value: DecimalLike): Prisma.Decimal {
  return new Prisma.Decimal(value);
}
