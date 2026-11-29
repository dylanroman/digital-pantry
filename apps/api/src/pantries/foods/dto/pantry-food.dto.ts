import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from "class-validator";

import { FoodSummaryDto } from "../../../catalog/foods/dto/food.dto.js";
import { SortOrderQueryDto } from "../../../common/dto/pagination.dto.js";
import { trimString } from "../../../common/utils/normalize.js";
import {
  DecimalAmountOptions,
  IsDecimalAmount,
} from "../../../common/validation/is-decimal-amount.decorator.js";

/** PantryFood.quantity is DECIMAL(12,3). */
export const QUANTITY_SCALE = 3;
/** pantry_food_note.note is 1-500 characters (CHECK constraint). */
export const MAX_NOTE_LENGTH = 500;
export const QUANTITY_RULES: DecimalAmountOptions = {
  integerDigits: 9,
  fractionDigits: QUANTITY_SCALE,
  allowZero: true,
};
const CONSUME_RULES: DecimalAmountOptions = {
  ...QUANTITY_RULES,
  allowZero: false,
};

/** Decimals are accepted as JSON numbers or strings. */
const DECIMAL_SCHEMA = {
  oneOf: [{ type: "string" }, { type: "number" }],
};

/** PostgreSQL INTEGER upper bound (usda_food.fdc_id). */
const MAX_FDC_ID = 2_147_483_647;

/** Provide exactly one of `foodId` or `fdcId`. */
export class AddPantryFoodDto {
  @ApiPropertyOptional({
    format: "uuid",
    description: "A food already in the database. Provide this or fdcId.",
  })
  @IsOptional()
  @IsUUID("all")
  foodId?: string;

  @ApiPropertyOptional({
    example: 2517161,
    description:
      "USDA FoodData Central id. Looked up in the database first and imported from USDA if missing. Provide this or foodId.",
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_FDC_ID)
  fdcId?: number;

  @ApiProperty({
    ...DECIMAL_SCHEMA,
    example: "2.5",
    description:
      "Non-negative decimal (number or string), max 9 integer digits and 3 decimals",
  })
  @IsDecimalAmount(QUANTITY_RULES)
  quantity: string;

  @ApiPropertyOptional({
    example: "Top shelf, opened Monday",
    maxLength: MAX_NOTE_LENGTH,
    description: "Optional note on this pantry item. Blank means no note.",
  })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(MAX_NOTE_LENGTH)
  notes?: string;
}

/** Partial update: quantity and/or notes (at least one). */
export class UpdatePantryFoodDto {
  @ApiPropertyOptional({
    ...DECIMAL_SCHEMA,
    example: "4",
    description: "New absolute quantity. Non-negative decimal, max 3 decimals",
  })
  @ValidateIf((dto: UpdatePantryFoodDto) => dto.quantity !== undefined)
  @IsDecimalAmount(QUANTITY_RULES)
  quantity?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: MAX_NOTE_LENGTH,
    description: "New note. `null` or a blank string removes the note.",
  })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(MAX_NOTE_LENGTH)
  notes?: string | null;
}

export const MAX_BULK_ITEMS = 100;

/** One food to add; provide exactly one of `foodId` or `fdcId`. */
export class BulkPantryItemDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID("all")
  foodId?: string;

  @ApiPropertyOptional({ example: 2676443 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_FDC_ID)
  fdcId?: number;

  @ApiProperty({
    ...DECIMAL_SCHEMA,
    example: "1",
    description:
      "Amount to add (> 0). Added to the current quantity if the food is already in the pantry",
  })
  @IsDecimalAmount(CONSUME_RULES)
  quantity: string;

  @ApiPropertyOptional({
    example: "GV WHL MLK GAL",
    maxLength: 200,
    description:
      "The receipt line this item came from. It's remembered, so the same line matches this food next time",
  })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  receiptLine?: string;
}

export class BulkAddPantryFoodsDto {
  @ApiProperty({ type: [BulkPantryItemDto], maxItems: MAX_BULK_ITEMS })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BULK_ITEMS)
  @ValidateNested({ each: true })
  @Type(() => BulkPantryItemDto)
  items: BulkPantryItemDto[];
}

export class ConsumePantryFoodDto {
  @ApiProperty({
    ...DECIMAL_SCHEMA,
    example: "0.5",
    description:
      "Amount to subtract. Decimal > 0, max 3 decimals, not more than the current quantity",
  })
  @IsDecimalAmount(CONSUME_RULES)
  amount: string;
}

export const PANTRY_FOOD_SORT_FIELDS = ["foodName", "quantity"] as const;
export type PantryFoodSortField = (typeof PANTRY_FOOD_SORT_FIELDS)[number];

export class ListPantryFoodsQueryDto extends SortOrderQueryDto {
  @ApiPropertyOptional({
    description: "Case-insensitive substring match on food name",
    maxLength: 100,
  })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  search?: string;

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

  @ApiPropertyOptional({ enum: PANTRY_FOOD_SORT_FIELDS, default: "foodName" })
  @IsOptional()
  @IsIn(PANTRY_FOOD_SORT_FIELDS)
  sortBy: PantryFoodSortField = "foodName";
}

export class PantryFoodDto {
  @ApiProperty({ format: "uuid" })
  pantryId: string;

  @ApiProperty({ format: "uuid" })
  foodId: string;

  @ApiProperty({
    example: "2.500",
    description: "Decimal string with 3 decimal places",
  })
  quantity: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: "Top shelf, opened Monday",
    description: "Note on this pantry item, or null",
  })
  notes: string | null;

  @ApiProperty({ type: FoodSummaryDto })
  food: FoodSummaryDto;
}

export class ConsumeResultDto {
  @ApiProperty({ format: "uuid" })
  pantryId: string;

  @ApiProperty({ format: "uuid" })
  foodId: string;

  @ApiProperty({ example: "0.500", description: "Amount that was subtracted" })
  consumed: string;

  @ApiProperty({
    example: "2.000",
    description: "Quantity left after consuming",
  })
  quantity: string;

  @ApiProperty({
    example: false,
    description:
      "true when the quantity reached 0 and the food was removed from the pantry",
  })
  removed: boolean;
}
