import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsNotEmpty, IsOptional, IsString, MaxLength } from "class-validator";

import { AuthResponseDto } from "../../dto/auth-response.dto.js";
import { PASSWORD_MAX_LENGTH } from "../../password-policy.js";

export class GoogleIdTokenDto {
  @ApiProperty({
    description:
      "The ID token from Google's token endpoint (OpenID Connect authorization code flow)",
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(4096)
  idToken: string;

  @ApiPropertyOptional({
    description:
      "The nonce sent in the authorization request; the token must contain it",
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  nonce?: string;
}

export class GoogleLinkWithPasswordDto {
  @ApiProperty({
    description: "linkToken from a LINK_REQUIRED response (valid 10 minutes)",
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(4096)
  linkToken: string;

  @ApiProperty({ example: "Correct-Horse-42" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(PASSWORD_MAX_LENGTH)
  password: string;
}

export const GOOGLE_SIGN_IN_STATUSES = [
  "SIGNED_IN",
  "ACCOUNT_CREATED",
  "LINK_REQUIRED",
] as const;
export type GoogleSignInStatus = (typeof GOOGLE_SIGN_IN_STATUSES)[number];

export class GoogleSignInResponseDto {
  @ApiProperty({
    enum: GOOGLE_SIGN_IN_STATUSES,
    description:
      "SIGNED_IN: the Google account is linked; ACCOUNT_CREATED: a new account was made; LINK_REQUIRED: an account with this email exists, so confirm its password with POST /auth/google/link-with-password",
  })
  status: GoogleSignInStatus;

  @ApiProperty({ example: "ada@gmail.com" })
  email: string;

  @ApiProperty({
    type: AuthResponseDto,
    nullable: true,
    description: "Set for SIGNED_IN and ACCOUNT_CREATED",
  })
  auth: AuthResponseDto | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: "Set for LINK_REQUIRED; valid for 10 minutes",
  })
  linkToken: string | null;
}
