import { ApiProperty } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  IsStrongPassword,
  MaxLength,
} from "class-validator";

import { normalizeEmail, trimString } from "../../common/utils/normalize.js";
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_RULES,
  PASSWORD_STRENGTH,
} from "../password-policy.js";

const normalizeEmailValue = ({ value }: { value: unknown }): unknown =>
  typeof value === "string" ? normalizeEmail(value) : value;

export class RegisterDto {
  @ApiProperty({
    example: "ada@example.com",
    maxLength: 254,
    description: "Trimmed and lowercased before storage; must be unique",
  })
  @Transform(normalizeEmailValue)
  @IsEmail({}, { message: "email must be a valid email address" })
  @MaxLength(254)
  email: string;

  @ApiProperty({
    example: "Correct-Horse-42",
    minLength: PASSWORD_MIN_LENGTH,
    maxLength: PASSWORD_MAX_LENGTH,
    description: PASSWORD_RULES,
  })
  @IsString()
  @MaxLength(PASSWORD_MAX_LENGTH, { message: PASSWORD_RULES })
  @IsStrongPassword(PASSWORD_STRENGTH, { message: PASSWORD_RULES })
  password: string;

  @ApiProperty({ example: "Ada", maxLength: 100 })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  firstName: string;

  @ApiProperty({ example: "Lovelace", maxLength: 100 })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  lastName: string;
}

export class LoginDto {
  @ApiProperty({ example: "ada@example.com" })
  @Transform(normalizeEmailValue)
  @IsEmail({}, { message: "email must be a valid email address" })
  @MaxLength(254)
  email: string;

  @ApiProperty({ example: "Correct-Horse-42" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(PASSWORD_MAX_LENGTH)
  password: string;
}

/** Adds a password to an account that has none (signed up with Google). */
export class SetPasswordDto {
  @ApiProperty({
    example: "Correct-Horse-42",
    minLength: PASSWORD_MIN_LENGTH,
    maxLength: PASSWORD_MAX_LENGTH,
    description: PASSWORD_RULES,
  })
  @IsString()
  @MaxLength(PASSWORD_MAX_LENGTH, { message: PASSWORD_RULES })
  @IsStrongPassword(PASSWORD_STRENGTH, { message: PASSWORD_RULES })
  password: string;
}
