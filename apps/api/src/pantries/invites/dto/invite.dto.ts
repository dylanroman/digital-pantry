import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsEmail, IsEnum, IsIn, IsOptional, MaxLength } from "class-validator";

import { PaginationQueryDto } from "../../../common/dto/pagination.dto.js";
import { normalizeEmail } from "../../../common/utils/normalize.js";
import { InviteStatus } from "../../../generated/prisma/client.js";
import { UserSummaryDto } from "../../../users/dto/user-profile.dto.js";

export const INVITE_STATUSES = Object.values(InviteStatus);
export const INVITE_RESPONSES = [
  InviteStatus.ACCEPTED,
  InviteStatus.DECLINED,
] as const;
export type InviteResponse = (typeof INVITE_RESPONSES)[number];

export class CreateInviteDto {
  @ApiProperty({
    example: "grace@example.com",
    description: "Email of the registered user to invite",
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" ? normalizeEmail(value) : value,
  )
  @IsEmail({}, { message: "email must be a valid email address" })
  @MaxLength(254)
  email: string;
}

export class RespondToInviteDto {
  @ApiProperty({
    enum: INVITE_RESPONSES,
    description: "ACCEPTED joins the pantry; DECLINED rejects the invite",
  })
  @IsIn(INVITE_RESPONSES, {
    message: "status must be one of: ACCEPTED, DECLINED",
  })
  status: InviteResponse;
}

export class ListInvitesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: INVITE_STATUSES,
    description: "Only invites with this status",
  })
  @IsOptional()
  @IsEnum(InviteStatus)
  status?: InviteStatus;
}

export class PantryInviteDto {
  @ApiProperty({ format: "uuid" })
  pantryId: string;

  @ApiProperty({ example: "Home Kitchen" })
  pantryName: string;

  @ApiProperty({ format: "uuid", description: "The invited user" })
  userId: string;

  @ApiProperty({ enum: INVITE_STATUSES })
  status: InviteStatus;

  @ApiProperty({ type: UserSummaryDto })
  invitee: UserSummaryDto;

  @ApiProperty({
    type: UserSummaryDto,
    description: "The user who sent the invite (invited_by)",
  })
  invitedBy: UserSummaryDto;
}
