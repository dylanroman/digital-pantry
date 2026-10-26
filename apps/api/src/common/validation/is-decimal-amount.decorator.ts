import { applyDecorators } from "@nestjs/common";
import { Transform } from "class-transformer";
import { registerDecorator, ValidationOptions } from "class-validator";

export interface DecimalAmountOptions {
  /** Maximum digits before the decimal point. */
  integerDigits: number;
  /** Maximum digits after the decimal point. */
  fractionDigits: number;
  /** Whether 0 is accepted (quantities may be 0, consumed amounts may not). */
  allowZero: boolean;
}

export function isDecimalAmount(
  value: unknown,
  { integerDigits, fractionDigits, allowZero }: DecimalAmountOptions,
): boolean {
  if (typeof value !== "string") return false;
  const pattern = new RegExp(
    `^\\d{1,${integerDigits}}(\\.\\d{1,${fractionDigits}})?$`,
  );
  if (!pattern.test(value)) return false;
  return allowZero || /[1-9]/.test(value);
}

/**
 * Accepts a non-negative decimal as a JSON number (2.5) or string ("2.5").
 * Numbers are converted to strings first so the value can be stored in a
 * PostgreSQL DECIMAL column without binary floating-point drift.
 */
export function IsDecimalAmount(
  options: DecimalAmountOptions,
  validationOptions?: ValidationOptions,
): PropertyDecorator {
  const comparison = options.allowZero
    ? "a non-negative decimal"
    : "a decimal greater than 0";
  return applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      typeof value === "number" && Number.isFinite(value)
        ? value.toString()
        : typeof value === "string"
          ? value.trim()
          : value,
    ),
    (target: object, propertyKey: string | symbol) => {
      registerDecorator({
        name: "isDecimalAmount",
        target: target.constructor,
        propertyName: propertyKey.toString(),
        options: {
          message: `$property must be ${comparison} with at most ${options.integerDigits} integer digits and ${options.fractionDigits} decimal places`,
          ...validationOptions,
        },
        validator: {
          validate: (value: unknown) => isDecimalAmount(value, options),
        },
      });
    },
  );
}
