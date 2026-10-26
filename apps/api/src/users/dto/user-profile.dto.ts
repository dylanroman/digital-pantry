import { ApiProperty } from "@nestjs/swagger";

/** Public view of a user. Never includes password_hash or other auth internals. */
export class UserProfileDto {
  @ApiProperty({
    format: "uuid",
    example: "8f14e45f-ceea-4e7a-9c1b-6c5d2a1b3c4d",
  })
  userId: string;

  @ApiProperty({ example: "ada@example.com" })
  email: string;

  @ApiProperty({ example: "Ada" })
  firstName: string;

  @ApiProperty({ example: "Lovelace" })
  lastName: string;

  @ApiProperty({ format: "date-time", example: "2026-10-25T12:00:00.000Z" })
  createdAt: string;
}

/** Minimal user reference used inside other resources (no email). */
export class UserSummaryDto {
  @ApiProperty({ format: "uuid" })
  userId: string;

  @ApiProperty({ example: "Ada" })
  firstName: string;

  @ApiProperty({ example: "Lovelace" })
  lastName: string;
}

export function toUserProfileDto(user: {
  userId: string;
  firstName: string;
  lastName: string;
  createdAt: Date;
  auth: { email: string } | null;
}): UserProfileDto {
  return {
    userId: user.userId,
    email: user.auth?.email ?? "",
    firstName: user.firstName,
    lastName: user.lastName,
    createdAt: user.createdAt.toISOString(),
  };
}

export function toUserSummaryDto(user: {
  userId: string;
  firstName: string;
  lastName: string;
}): UserSummaryDto {
  return {
    userId: user.userId,
    firstName: user.firstName,
    lastName: user.lastName,
  };
}
