import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from "class-validator";

import { SortOrderQueryDto } from "../../common/dto/pagination.dto.js";
import { trimString } from "../../common/utils/normalize.js";
import { PANTRY_ROLES } from "../pantry-access.service.js";
import type { PantryRole } from "../pantry-access.service.js";

export class CreatePantryDto {
  @ApiProperty({ example: "Home Kitchen", maxLength: 100 })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  pantryName: string;
}

export class UpdatePantryDto {
  @ApiProperty({ example: "Shared Apartment Pantry", maxLength: 100 })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  pantryName: string;
}

export class ListPantriesQueryDto extends SortOrderQueryDto {
  @ApiPropertyOptional({
    description: "Case-insensitive substring match on pantryName",
    maxLength: 100,
  })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    enum: PANTRY_ROLES,
    description: "Only pantries where the caller has this role",
  })
  @IsOptional()
  @IsIn(PANTRY_ROLES)
  role?: PantryRole;

  @ApiPropertyOptional({ enum: ["pantryName"], default: "pantryName" })
  @IsOptional()
  @IsIn(["pantryName"])
  sortBy = "pantryName" as const;
}

export class PantryDto {
  @ApiProperty({ format: "uuid" })
  pantryId: string;

  @ApiProperty({ example: "Home Kitchen" })
  pantryName: string;

  @ApiProperty({ format: "uuid" })
  ownerId: string;

  @ApiProperty({
    enum: PANTRY_ROLES,
    description: "The caller's role in this pantry",
  })
  role: PantryRole;

  @ApiProperty({
    example: 2,
    description: "Number of members, including the owner",
  })
  memberCount: number;

  @ApiProperty({
    example: 12,
    description: "Number of distinct foods in the pantry",
  })
  foodCount: number;
}

export const PANTRY_COUNTS = {
  _count: { select: { members: true, foods: true } },
} as const;

export function toPantryDto(
  pantry: {
    pantryId: string;
    pantryName: string;
    ownerId: string;
    _count: { members: number; foods: number };
  },
  userId: string,
): PantryDto {
  return {
    pantryId: pantry.pantryId,
    pantryName: pantry.pantryName,
    ownerId: pantry.ownerId,
    role: pantry.ownerId === userId ? "OWNER" : "MEMBER",
    memberCount: pantry._count.members,
    foodCount: pantry._count.foods,
  };
}
