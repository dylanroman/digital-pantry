import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from "class-validator";

import { toBoolean, trimString } from "../../../common/utils/normalize.js";
import { IsDecimalAmount } from "../../../common/validation/is-decimal-amount.decorator.js";
import { FoodSourceType } from "../../../generated/prisma/client.js";
import { SearchQueryDto } from "../../dto/catalog-query.dto.js";
import { FOOD_SOURCE_TYPES } from "./food.dto.js";

/** food.serving_size is DECIMAL(10,3); food_nutrient.amount is DECIMAL(14,4). */
const SERVING_SIZE_RULES = {
  integerDigits: 7,
  fractionDigits: 3,
  allowZero: false,
};
const NUTRIENT_AMOUNT_RULES = {
  integerDigits: 10,
  fractionDigits: 4,
  allowZero: true,
};
const DECIMAL_SCHEMA = { oneOf: [{ type: "string" }, { type: "number" }] };
export const MAX_FOOD_NUTRIENTS = 100;

export class FoodNutrientInputDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID("all")
  nutrientId: string;

  @ApiProperty({
    ...DECIMAL_SCHEMA,
    example: "5.5",
    description:
      "Amount per serving, decimal >= 0 with at most 4 decimal places",
  })
  @IsDecimalAmount(NUTRIENT_AMOUNT_RULES)
  amount: string;
}

const NUTRIENTS_DESCRIPTION =
  "Optional nutrient amounts per serving. Each nutrientId may appear once.";

export class CreateFoodDto {
  @ApiProperty({ example: "Grandma's Granola", maxLength: 200 })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  foodName: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  @IsOptional()
  @IsUUID("all")
  brandId?: string | null;

  @ApiPropertyOptional({
    format: "uuid",
    nullable: true,
    description: "A USDA category from GET /categories",
  })
  @IsOptional()
  @IsUUID("all")
  categoryId?: string | null;

  @ApiPropertyOptional({
    ...DECIMAL_SCHEMA,
    nullable: true,
    example: "55",
    description:
      "Decimal > 0 with at most 3 decimal places. Requires servingSizeUnitId.",
  })
  @IsOptional()
  @IsDecimalAmount(SERVING_SIZE_RULES)
  servingSize?: string | null;

  @ApiPropertyOptional({
    format: "uuid",
    nullable: true,
    description: "Unit of servingSize. Requires servingSize.",
  })
  @IsOptional()
  @IsUUID("all")
  servingSizeUnitId?: string | null;

  @ApiPropertyOptional({
    type: [FoodNutrientInputDto],
    description: NUTRIENTS_DESCRIPTION,
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_FOOD_NUTRIENTS)
  @ArrayUnique((entry: FoodNutrientInputDto) => entry?.nutrientId, {
    message: "nutrients must not contain the same nutrientId twice",
  })
  @ValidateNested({ each: true })
  @Type(() => FoodNutrientInputDto)
  nutrients?: FoodNutrientInputDto[];
}

/**
 * Partial update. Omitted fields are unchanged; `null` clears brandId,
 * servingSize, or servingSizeUnitId; `nutrients` replaces the whole list
 * (`[]` removes all nutrient data).
 */
export class UpdateFoodDto {
  @ApiPropertyOptional({ example: "Grandma's Maple Granola", maxLength: 200 })
  @ValidateIf((dto: UpdateFoodDto) => dto.foodName !== undefined)
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  foodName?: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  @IsOptional()
  @IsUUID("all")
  brandId?: string | null;

  @ApiPropertyOptional({
    format: "uuid",
    nullable: true,
    description: "A USDA category from GET /categories",
  })
  @IsOptional()
  @IsUUID("all")
  categoryId?: string | null;

  @ApiPropertyOptional({ ...DECIMAL_SCHEMA, nullable: true, example: "60" })
  @IsOptional()
  @IsDecimalAmount(SERVING_SIZE_RULES)
  servingSize?: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  @IsOptional()
  @IsUUID("all")
  servingSizeUnitId?: string | null;

  @ApiPropertyOptional({
    type: [FoodNutrientInputDto],
    description: `${NUTRIENTS_DESCRIPTION} Replaces all existing nutrient rows.`,
  })
  @ValidateIf((dto: UpdateFoodDto) => dto.nutrients !== undefined)
  @IsArray()
  @ArrayMaxSize(MAX_FOOD_NUTRIENTS)
  @ArrayUnique((entry: FoodNutrientInputDto) => entry?.nutrientId, {
    message: "nutrients must not contain the same nutrientId twice",
  })
  @ValidateNested({ each: true })
  @Type(() => FoodNutrientInputDto)
  nutrients?: FoodNutrientInputDto[];
}

export const FOOD_SORT_FIELDS = [
  "foodName",
  "fdcId",
  "lastSyncedAt",
  "createdAt",
] as const;
export type FoodSortField = (typeof FOOD_SORT_FIELDS)[number];

export class ListFoodsQueryDto extends SearchQueryDto {
  @ApiPropertyOptional({
    enum: FOOD_SOURCE_TYPES,
    description: "Only USDA or only user-defined foods",
  })
  @IsOptional()
  @IsEnum(FoodSourceType)
  sourceType?: FoodSourceType;

  @ApiPropertyOptional({ description: "true: only foods the caller created" })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  mine?: boolean;

  @ApiPropertyOptional({
    format: "uuid",
    description: "Only foods of this brand",
  })
  @IsOptional()
  @IsUUID("all")
  brandId?: string;

  @ApiPropertyOptional({
    format: "uuid",
    description: "Only foods in this USDA category",
  })
  @IsOptional()
  @IsUUID("all")
  categoryId?: string;

  @ApiPropertyOptional({
    format: "uuid",
    description: "Only foods whose serving size uses this unit",
  })
  @IsOptional()
  @IsUUID("all")
  unitId?: string;

  @ApiPropertyOptional({ description: "Exact FoodData Central id" })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  fdcId?: number;

  @ApiPropertyOptional({ enum: FOOD_SORT_FIELDS, default: "foodName" })
  @IsOptional()
  @IsIn(FOOD_SORT_FIELDS)
  sortBy: FoodSortField = "foodName";
}
