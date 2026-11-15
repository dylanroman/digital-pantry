import { ApiProperty } from "@nestjs/swagger";

/** Column scales from schema.prisma, used when serializing decimals. */
export const SERVING_SIZE_SCALE = 3;
export const NUTRIENT_AMOUNT_SCALE = 4;

export class CategoryDto {
  @ApiProperty({ format: "uuid" })
  categoryId: string;

  @ApiProperty({
    example: "Processed Cereal Products",
    description: "A USDA FoodData Central branded-food category",
  })
  categoryName: string;
}

export class UnitDto {
  @ApiProperty({ format: "uuid" })
  unitId: string;

  @ApiProperty({ example: "g" })
  unitName: string;
}

export class BrandDto {
  @ApiProperty({ format: "uuid" })
  brandId: string;

  @ApiProperty({ example: "Pantry Basics" })
  brandName: string;
}

export class BrandDetailDto extends BrandDto {
  @ApiProperty({ example: 4, description: "Number of foods with this brand" })
  foodCount: number;
}

export class NutrientDto {
  @ApiProperty({ format: "uuid" })
  nutrientId: string;

  @ApiProperty({ example: "Protein" })
  nutrientName: string;

  @ApiProperty({ type: UnitDto })
  unit: UnitDto;
}

// ---------------------------------------------------------------------------
// Mappers (Prisma rows -> response DTOs)
// ---------------------------------------------------------------------------

export type CategoryRow = { categoryId: string; categoryName: string };

export type UnitRow = { unitId: string; unitName: string };
export type BrandRow = { brandId: string; brandName: string };

export const toCategoryDto = (category: CategoryRow): CategoryDto => ({
  categoryId: category.categoryId,
  categoryName: category.categoryName,
});

export const toUnitDto = (unit: UnitRow): UnitDto => ({
  unitId: unit.unitId,
  unitName: unit.unitName,
});

export const toBrandDto = (brand: BrandRow): BrandDto => ({
  brandId: brand.brandId,
  brandName: brand.brandName,
});

export const toNutrientDto = (nutrient: {
  nutrientId: string;
  nutrientName: string;
  unit: UnitRow;
}): NutrientDto => ({
  nutrientId: nutrient.nutrientId,
  nutrientName: nutrient.nutrientName,
  unit: toUnitDto(nutrient.unit),
});
