import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import {
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";

import { trimString } from "../../../../common/utils/normalize.js";
import { UsdaDataType } from "../../../../generated/prisma/client.js";

export const USDA_SEARCH_MAX_PAGE = 20;
export const USDA_SEARCH_MAX_PAGE_SIZE = 25;

export class UsdaSearchQueryDto {
  @ApiProperty({ example: "cheerios", minLength: 2, maxLength: 100 })
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  query: string;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: USDA_SEARCH_MAX_PAGE,
    default: 1,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(USDA_SEARCH_MAX_PAGE)
  page: number = 1;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: USDA_SEARCH_MAX_PAGE_SIZE,
    default: 10,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(USDA_SEARCH_MAX_PAGE_SIZE)
  pageSize: number = 10;
}

export class UsdaSearchResultDto {
  @ApiProperty({ example: 2517161, description: "USDA FoodData Central id" })
  fdcId: number;

  @ApiProperty({
    enum: UsdaDataType,
    description:
      "BRANDED (packaged product), FOUNDATION or SR_LEGACY (generic foods like bananas)",
  })
  dataType: UsdaDataType;

  @ApiProperty({ example: "Cheerios Cereal" })
  foodName: string;

  @ApiProperty({ type: String, nullable: true, example: "Cheerios" })
  brandName: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: "Processed Cereal Products",
    description: "USDA branded-food category (normalized)",
  })
  categoryName: string | null;

  @ApiProperty({ type: String, nullable: true, example: "20.000" })
  servingSize: string | null;

  @ApiProperty({ type: String, nullable: true, example: "g" })
  servingSizeUnit: string | null;

  @ApiProperty({ type: String, nullable: true, example: "3/4 cup (20g)" })
  householdServing: string | null;

  @ApiProperty({
    type: String,
    format: "uuid",
    nullable: true,
    description:
      "Set when this USDA food is already in the database (adding it won't call USDA)",
  })
  foodId: string | null;
}
