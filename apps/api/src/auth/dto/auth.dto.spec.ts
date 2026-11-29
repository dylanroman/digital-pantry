import { plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";

import { RegisterDto } from "./auth.dto.js";

const valid = {
  email: "  Ada@Example.COM ",
  password: "Correct-Horse-42",
  firstName: "  Ada ",
  lastName: "Lovelace",
};

const errorsFor = (input: Record<string, unknown>) =>
  validateSync(plainToInstance(RegisterDto, input)).map((e) => e.property);

describe("RegisterDto", () => {
  it("normalizes email and trims names", () => {
    const dto = plainToInstance(RegisterDto, valid);
    expect(dto.email).toBe("ada@example.com");
    expect(dto.firstName).toBe("Ada");
    expect(validateSync(dto)).toHaveLength(0);
  });

  it.each([
    "short1!A",
    "alllowercase-42",
    "ALLUPPERCASE-42",
    "NoNumbers-Here",
    "NoSymbols42Here",
  ])("rejects weak password %p", (password) => {
    expect(errorsFor({ ...valid, password })).toEqual(["password"]);
  });

  it("rejects invalid email and blank names", () => {
    expect(
      errorsFor({ ...valid, email: "nope", firstName: "   " }).sort(),
    ).toEqual(["email", "firstName"]);
  });
});
