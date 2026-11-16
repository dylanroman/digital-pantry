import { ApiProperty } from "@nestjs/swagger";

export class GoogleSignInMethodDto {
  @ApiProperty({ description: "A Google account is linked" })
  linked: boolean;

  @ApiProperty({ type: String, format: "date-time", nullable: true })
  linkedAt: string | null;
}

/** How the user can sign in. */
export class SignInMethodsDto {
  @ApiProperty({ example: "ada@example.com" })
  email: string;

  @ApiProperty({ description: "The account has a password" })
  password: boolean;

  @ApiProperty({ type: GoogleSignInMethodDto })
  google: GoogleSignInMethodDto;

  @ApiProperty({
    description: "Sign in with Google is configured on this server",
  })
  googleAvailable: boolean;
}
