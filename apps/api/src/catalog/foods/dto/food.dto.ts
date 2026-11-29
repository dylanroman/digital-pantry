import { ApiProperty } from "@nestjs/swagger";

import {
  decimalToString,
  type DecimalLike,
} from "../../../common/utils/decimal.js";
import {
  FoodSourceType,
  UsdaDataType,
} from "../../../generated/prisma/client.js";
import {
  BrandDto,
  type BrandRow,
  CategoryDto,
  type CategoryRow,
  toCategoryDto,
  NUTRIENT_AMOUNT_SCALE,
  SERVING_SIZE_SCALE,
  toBrandDto,
  toUnitDto,
  UnitDto,
  type UnitRow,
} from "../../dto/catalog.dto.js";

export const FOOD_SOURCE_TYPES = Object.values(FoodSourceType);

export class FoodSummaryDto {
  @ApiProperty({ format: "uuid" })
  foodId: string;

  @ApiProperty({
    enum: FOOD_SOURCE_TYPES,
    description:
      "USDA_BRANDED (imported from USDA FoodData Central, any dataset; see usdaDataType) or USER_DEFINED",
  })
  sourceType: FoodSourceType;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 9_000_001,
    description: "USDA FoodData Central id; null for user-defined foods",
  })
  fdcId: number | null;

  @ApiProperty({
    enum: UsdaDataType,
    nullable: true,
    description:
      "USDA dataset: BRANDED (packaged product), FOUNDATION or SR_LEGACY (generic foods). null for user-defined foods",
  })
  usdaDataType: UsdaDataType | null;

  @ApiProperty({ example: "Rolled Oats" })
  foodName: string;

  @ApiProperty({ type: BrandDto, nullable: true })
  brand: BrandDto | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: "00016000275263",
    description: "Barcode as a 14-digit GTIN (branded USDA foods), or null",
  })
  barcode: string | null;

  @ApiProperty({
    type: CategoryDto,
    nullable: true,
    description: "USDA FoodData Central branded-food category, or null",
  })
  category: CategoryDto | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: "40.000",
    description: "Decimal string; null when no serving size is recorded",
  })
  servingSize: string | null;

  @ApiProperty({ type: UnitDto, nullable: true })
  servingSizeUnit: UnitDto | null;

  @ApiProperty({
    type: String,
    format: "date-time",
    nullable: true,
    description:
      "Last FoodData Central sync; always null for user-defined foods",
  })
  lastSyncedAt: string | null;

  @ApiProperty({
    type: String,
    format: "uuid",
    nullable: true,
    description: "Creator of a user-defined food; null for USDA foods",
  })
  createdBy: string | null;

  @ApiProperty({ format: "date-time" })
  createdAt: string;
}

export class FoodNutrientDto {
  @ApiProperty({ format: "uuid" })
  nutrientId: string;

  @ApiProperty({ example: "Protein" })
  nutrientName: string;

  @ApiProperty({
    example: "13.1500",
    description: "Amount per serving (decimal string)",
  })
  amount: string;

  @ApiProperty({ type: UnitDto })
  unit: UnitDto;
}

export class FoodDetailDto extends FoodSummaryDto {
  @ApiProperty({
    type: [FoodNutrientDto],
    description:
      "May be empty, e.g. for user-defined foods without nutrient data",
  })
  nutrients: FoodNutrientDto[];
}

// ---------------------------------------------------------------------------
// Mappers (Prisma rows -> response DTOs)
// ---------------------------------------------------------------------------

/**
 * A food's API view is assembled from the supertype and its 1:0..1 tables:
 * usda_food / user_food (exactly one), food_brand and serving_size (optional).
 */
export const FOOD_SUMMARY_INCLUDE = {
  usdaFood: true,
  userFood: true,
  foodBrand: { include: { brand: true } },
  foodCategory: { include: { category: true } },
  barcode: true,
  servingSize: { include: { unit: true } },
} as const;

export const FOOD_DETAIL_INCLUDE = {
  ...FOOD_SUMMARY_INCLUDE,
  nutrients: {
    include: { nutrient: { include: { unit: true } } },
    orderBy: { nutrient: { nutrientName: "asc" } },
  },
} as const;

export type FoodSummaryRow = {
  foodId: string;
  sourceType: FoodSourceType;
  foodName: string;
  createdAt: Date;
  usdaFood: {
    fdcId: number;
    dataType: UsdaDataType;
    lastSyncedAt: Date;
  } | null;
  userFood: { createdBy: string } | null;
  foodBrand: { brand: BrandRow } | null;
  foodCategory: { category: CategoryRow } | null;
  barcode: { gtin: string } | null;
  /** Row from the serving_size table (at most one per food). */
  servingSize: { amount: DecimalLike; unit: UnitRow } | null;
};

export type FoodDetailRow = FoodSummaryRow & {
  nutrients: {
    amount: DecimalLike;
    nutrient: { nutrientId: string; nutrientName: string; unit: UnitRow };
  }[];
};

export const toFoodSummaryDto = (food: FoodSummaryRow): FoodSummaryDto => ({
  foodId: food.foodId,
  sourceType: food.sourceType,
  fdcId: food.usdaFood?.fdcId ?? null,
  usdaDataType: food.usdaFood?.dataType ?? null,
  foodName: food.foodName,
  brand: food.foodBrand ? toBrandDto(food.foodBrand.brand) : null,
  barcode: food.barcode?.gtin ?? null,
  category: food.foodCategory
    ? toCategoryDto(food.foodCategory.category)
    : null,
  servingSize: food.servingSize
    ? decimalToString(food.servingSize.amount, SERVING_SIZE_SCALE)
    : null,
  servingSizeUnit: food.servingSize ? toUnitDto(food.servingSize.unit) : null,
  lastSyncedAt: food.usdaFood?.lastSyncedAt.toISOString() ?? null,
  createdBy: food.userFood?.createdBy ?? null,
  createdAt: food.createdAt.toISOString(),
});

export const toFoodDetailDto = (food: FoodDetailRow): FoodDetailDto => ({
  ...toFoodSummaryDto(food),
  nutrients: food.nutrients.map((entry) => ({
    nutrientId: entry.nutrient.nutrientId,
    nutrientName: entry.nutrient.nutrientName,
    amount: decimalToString(entry.amount, NUTRIENT_AMOUNT_SCALE),
    unit: toUnitDto(entry.nutrient.unit),
  })),
});
