import { Injectable, NotFoundException } from "@nestjs/common";

import { Paginated, toSkipTake } from "../common/dto/pagination.dto.js";
import { Prisma } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { visibleFoodWhere } from "./foods/food-access.js";
import {
  ListBrandsQueryDto,
  ListCategoriesQueryDto,
  ListNutrientsQueryDto,
  ListUnitsQueryDto,
} from "./dto/catalog-query.dto.js";
import {
  BrandDetailDto,
  BrandDto,
  CategoryDto,
  NutrientDto,
  toBrandDto,
  toCategoryDto,
  toNutrientDto,
  toUnitDto,
  UnitDto,
} from "./dto/catalog.dto.js";

const contains = (search?: string) =>
  search ? { contains: search, mode: "insensitive" as const } : undefined;

/** Read-only catalog lookups: brands, nutrients, units. */
@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  async listBrands(query: ListBrandsQueryDto): Promise<Paginated<BrandDto>> {
    const where: Prisma.BrandWhereInput = { brandName: contains(query.search) };
    const [total, brands] = await this.prisma.$transaction([
      this.prisma.brand.count({ where }),
      this.prisma.brand.findMany({
        where,
        orderBy: [{ brandName: query.sortOrder }, { brandId: "asc" }],
        ...toSkipTake(query),
      }),
    ]);
    return Paginated.of(brands.map(toBrandDto), total, query);
  }

  /** `foodCount` only counts foods the caller can see. */
  async getBrand(userId: string, brandId: string): Promise<BrandDetailDto> {
    const brand = await this.prisma.brand.findUnique({ where: { brandId } });
    if (!brand) throw new NotFoundException("Brand not found");
    const foodCount = await this.prisma.food.count({
      where: { AND: [{ foodBrand: { brandId } }, visibleFoodWhere(userId)] },
    });
    return { ...toBrandDto(brand), foodCount };
  }

  async listNutrients(
    query: ListNutrientsQueryDto,
  ): Promise<Paginated<NutrientDto>> {
    const where: Prisma.NutrientWhereInput = {
      nutrientName: contains(query.search),
      unitId: query.unitId,
    };
    const [total, nutrients] = await this.prisma.$transaction([
      this.prisma.nutrient.count({ where }),
      this.prisma.nutrient.findMany({
        where,
        include: { unit: true },
        orderBy: [{ nutrientName: query.sortOrder }, { nutrientId: "asc" }],
        ...toSkipTake(query),
      }),
    ]);
    return Paginated.of(nutrients.map(toNutrientDto), total, query);
  }

  async getNutrient(nutrientId: string): Promise<NutrientDto> {
    const nutrient = await this.prisma.nutrient.findUnique({
      where: { nutrientId },
      include: { unit: true },
    });
    if (!nutrient) throw new NotFoundException("Nutrient not found");
    return toNutrientDto(nutrient);
  }

  async listUnits(query: ListUnitsQueryDto): Promise<Paginated<UnitDto>> {
    const where: Prisma.UnitWhereInput = { unitName: contains(query.search) };
    const [total, units] = await this.prisma.$transaction([
      this.prisma.unit.count({ where }),
      this.prisma.unit.findMany({
        where,
        orderBy: [{ unitName: query.sortOrder }, { unitId: "asc" }],
        ...toSkipTake(query),
      }),
    ]);
    return Paginated.of(units.map(toUnitDto), total, query);
  }

  async listCategories(
    query: ListCategoriesQueryDto,
  ): Promise<Paginated<CategoryDto>> {
    const where: Prisma.CategoryWhereInput = {
      categoryName: contains(query.search),
    };
    const [total, categories] = await this.prisma.$transaction([
      this.prisma.category.count({ where }),
      this.prisma.category.findMany({
        where,
        orderBy: [{ categoryName: query.sortOrder }, { categoryId: "asc" }],
        ...toSkipTake(query),
      }),
    ]);
    return Paginated.of(categories.map(toCategoryDto), total, query);
  }

  async getCategory(categoryId: string): Promise<CategoryDto> {
    const category = await this.prisma.category.findUnique({
      where: { categoryId },
    });
    if (!category) throw new NotFoundException("Category not found");
    return toCategoryDto(category);
  }

  async getUnit(unitId: string): Promise<UnitDto> {
    const unit = await this.prisma.unit.findUnique({ where: { unitId } });
    if (!unit) throw new NotFoundException("Unit not found");
    return toUnitDto(unit);
  }
}
