import { isStrongPassword } from "class-validator";

export const PASSWORD_MIN_LENGTH = 12;
/** Upper bound protects the hashing endpoint from very large inputs. */
export const PASSWORD_MAX_LENGTH = 128;
export const PASSWORD_RULES =
  "Password must be 12-128 characters and include an uppercase letter, a lowercase letter, a number, and a symbol";
export const PASSWORD_STRENGTH = {
  minLength: PASSWORD_MIN_LENGTH,
  minLowercase: 1,
  minUppercase: 1,
  minNumbers: 1,
  minSymbols: 1,
};

export function isAllowedPassword(password: string): boolean {
  return (
    password.length <= PASSWORD_MAX_LENGTH &&
    isStrongPassword(password, PASSWORD_STRENGTH)
  );
}
