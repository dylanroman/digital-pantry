import { ApiProperty } from "@nestjs/swagger";

import { UserProfileDto } from "../../users/dto/user-profile.dto.js";

export class AuthResponseDto {
  @ApiProperty({ example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..." })
  accessToken: string;

  @ApiProperty({ example: "Bearer" })
  tokenType: "Bearer";

  @ApiProperty({ example: 900, description: "Seconds until the token expires" })
  expiresIn: number;

  @ApiProperty({ type: UserProfileDto })
  user: UserProfileDto;
}
