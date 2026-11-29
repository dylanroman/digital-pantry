import { plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";

import {
  IsDecimalAmount,
  isDecimalAmount,
} from "./is-decimal-amount.decorator.js";

const QUANTITY = { integerDigits: 9, fractionDigits: 3, allowZero: true };

class QuantityDto {
  @IsDecimalAmount(QUANTITY)
  quantity: string;
}

class AmountDto {
  @IsDecimalAmount({ ...QUANTITY, allowZero: false })
  amount: string;
}

describe("isDecimalAmount", () => {
  it.each(["0", "1", "2.5", "0.001", "123456789.999", "007"])(
    "accepts %p",
    (value) => {
      expect(isDecimalAmount(value, QUANTITY)).toBe(true);
    },
  );

  it.each([
    "-1",
    "1.2345",
    "1234567890",
    "1e3",
    "",
    ".5",
    "5.",
    "abc",
    " 1",
    "NaN",
  ])("rejects %p", (value) => {
    expect(isDecimalAmount(value, QUANTITY)).toBe(false);
  });

  it("rejects zero when allowZero is false", () => {
    expect(isDecimalAmount("0.000", { ...QUANTITY, allowZero: false })).toBe(
      false,
    );
    expect(isDecimalAmount("0.001", { ...QUANTITY, allowZero: false })).toBe(
      true,
    );
  });
});

describe("@IsDecimalAmount", () => {
  it("converts JSON numbers to strings before validating", () => {
    const dto = plainToInstance(QuantityDto, { quantity: 2.5 });
    expect(dto.quantity).toBe("2.5");
    expect(validateSync(dto)).toHaveLength(0);
  });

  it.each([-1, Number.NaN, 1e21, true, null, undefined])(
    "rejects %p",
    (quantity) => {
      const errors = validateSync(plainToInstance(QuantityDto, { quantity }));
      expect(errors).toHaveLength(1);
      expect(Object.values(errors[0]?.constraints ?? {})[0]).toMatch(
        /non-negative decimal/,
      );
    },
  );

  it("uses a different message when zero is not allowed", () => {
    const errors = validateSync(plainToInstance(AmountDto, { amount: 0 }));
    expect(Object.values(errors[0]?.constraints ?? {})[0]).toMatch(
      /greater than 0/,
    );
  });
});
