import { ApiProperty } from "@nestjs/swagger";

import { PANTRY_ROLES } from "../../pantry-access.service.js";
import type { PantryRole } from "../../pantry-access.service.js";

export class PantryMemberDto {
  @ApiProperty({ format: "uuid" })
  userId: string;

  @ApiProperty({ format: "uuid" })
  pantryId: string;

  @ApiProperty({ example: "Grace" })
  firstName: string;

  @ApiProperty({ example: "Hopper" })
  lastName: string;

  @ApiProperty({ enum: PANTRY_ROLES })
  role: PantryRole;
}
