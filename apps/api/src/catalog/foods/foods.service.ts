import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import { Paginated, toSkipTake } from "../../common/dto/pagination.dto.js";
import { validationError } from "../../common/validation/validation-exception.factory.js";
import {
  type Food,
  FoodSourceType,
  Prisma,
  type ServingSize,
  type UserFood,
} from "../../generated/prisma/client.js";
import { isPrismaError, PrismaErrorCode } from "../../prisma/prisma-errors.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { visibleFoodWhere } from "./food-access.js";
import type {
  CreateFoodDto,
  FoodNutrientInputDto,
  ListFoodsQueryDto,
  UpdateFoodDto,
} from "./dto/food-input.dto.js";
import {
  FOOD_DETAIL_INCLUDE,
  FOOD_SUMMARY_INCLUDE,
  type FoodDetailDto,
  type FoodSummaryDto,
  toFoodDetailDto,
  toFoodSummaryDto,
} from "./dto/food.dto.js";

function foodOrderBy({
  sortBy,
  sortOrder,
}: ListFoodsQueryDto): Prisma.FoodOrderByWithRelationInput[] {
  switch (sortBy) {
    // USDA-only fields live in usda_food. Sorting by source type first keeps
    // user-defined foods (which have no such field) last in either direction.
    case "lastSyncedAt":
      return [{ sourceType: "asc" }, { usdaFood: { lastSyncedAt: sortOrder } }];
    case "fdcId":
      return [{ sourceType: "asc" }, { usdaFood: { fdcId: sortOrder } }];
    case "createdAt":
      return [{ createdAt: sortOrder }];
    case "foodName":
      return [{ foodName: sortOrder }];
  }
}

/**
 * Food catalog: USDA foods (read-only) and user-defined foods (owned by the
 * user who created them). Visibility rules live in `visibleFoodWhere`.
 */
@Injectable()
export class FoodsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    userId: string,
    query: ListFoodsQueryDto,
  ): Promise<Paginated<FoodSummaryDto>> {
    const where: Prisma.FoodWhereInput = {
      AND: [
        visibleFoodWhere(userId),
        {
          foodName: query.search
            ? { contains: query.search, mode: "insensitive" }
            : undefined,
          sourceType: query.sourceType,
          userFood: query.mine ? { createdBy: userId } : undefined,
          foodBrand: query.brandId ? { brandId: query.brandId } : undefined,
          foodCategory: query.categoryId
            ? { categoryId: query.categoryId }
            : undefined,
          servingSize: query.unitId ? { unitId: query.unitId } : undefined,
          usdaFood: query.fdcId ? { fdcId: query.fdcId } : undefined,
        },
      ],
    };
    const [total, foods] = await this.prisma.$transaction([
      this.prisma.food.count({ where }),
      this.prisma.food.findMany({
        where,
        include: FOOD_SUMMARY_INCLUDE,
        orderBy: [...foodOrderBy(query), { foodId: "asc" }],
        ...toSkipTake(query),
      }),
    ]);
    return Paginated.of(foods.map(toFoodSummaryDto), total, query);
  }

  /** 404 when the food doesn't exist or isn't visible to the caller. */
  async get(userId: string, foodId: string): Promise<FoodDetailDto> {
    const food = await this.prisma.food.findFirst({
      where: { AND: [{ foodId }, visibleFoodWhere(userId)] },
      include: FOOD_DETAIL_INCLUDE,
    });
    if (!food) throw new NotFoundException("Food not found");
    return toFoodDetailDto(food);
  }

  /** Creates a USER_DEFINED food owned by the caller (with optional nutrients). */
  async create(userId: string, dto: CreateFoodDto): Promise<FoodDetailDto> {
    const servingSize = dto.servingSize ?? null;
    const servingSizeUnit = dto.servingSizeUnitId ?? null;
    assertServingSizePair(servingSize, servingSizeUnit);
    await this.assertReferencesExist({
      brandId: dto.brandId ?? null,
      categoryId: dto.categoryId ?? null,
      servingSizeUnit,
      nutrients: dto.nutrients,
    });

    // Nested create: the food, its user_food subtype row, brand, serving size,
    // and nutrient rows are written atomically.
    const food = await this.prisma.food.create({
      data: {
        sourceType: FoodSourceType.USER_DEFINED,
        foodName: dto.foodName,
        userFood: { create: { createdBy: userId } },
        foodBrand: dto.brandId
          ? { create: { brandId: dto.brandId } }
          : undefined,
        foodCategory: dto.categoryId
          ? { create: { categoryId: dto.categoryId } }
          : undefined,
        servingSize:
          servingSize !== null && servingSizeUnit !== null
            ? { create: { amount: servingSize, unitId: servingSizeUnit } }
            : undefined,
        nutrients: dto.nutrients?.length
          ? { create: toNutrientRows(dto.nutrients) }
          : undefined,
      },
      include: FOOD_DETAIL_INCLUDE,
    });
    return toFoodDetailDto(food);
  }

  async update(
    userId: string,
    foodId: string,
    dto: UpdateFoodDto,
  ): Promise<FoodDetailDto> {
    if (Object.values(dto).every((value) => value === undefined)) {
      throw validationError("body", "Provide at least one field to update");
    }
    const food = await this.requireEditable(userId, foodId);

    const servingSize =
      dto.servingSize !== undefined
        ? dto.servingSize
        : (food.servingSize?.amount.toString() ?? null);
    const servingSizeUnit =
      dto.servingSizeUnitId !== undefined
        ? dto.servingSizeUnitId
        : (food.servingSize?.unitId ?? null);
    assertServingSizePair(servingSize, servingSizeUnit);
    await this.assertReferencesExist({
      brandId: dto.brandId ?? null,
      categoryId: dto.categoryId ?? null,
      servingSizeUnit: dto.servingSizeUnitId ?? null,
      nutrients: dto.nutrients,
    });

    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.foodName !== undefined) {
        await tx.food.update({
          where: { foodId },
          data: { foodName: dto.foodName },
        });
      }
      if (dto.categoryId === null) {
        await tx.foodCategory.deleteMany({ where: { foodId } });
      } else if (dto.categoryId !== undefined) {
        await tx.foodCategory.upsert({
          where: { foodId },
          create: { foodId, categoryId: dto.categoryId },
          update: { categoryId: dto.categoryId },
        });
      }
      if (dto.brandId === null) {
        await tx.foodBrand.deleteMany({ where: { foodId } });
      } else if (dto.brandId !== undefined) {
        await tx.foodBrand.upsert({
          where: { foodId },
          create: { foodId, brandId: dto.brandId },
          update: { brandId: dto.brandId },
        });
      }
      if (
        dto.servingSize !== undefined ||
        dto.servingSizeUnitId !== undefined
      ) {
        if (servingSize === null || servingSizeUnit === null) {
          await tx.servingSize.deleteMany({ where: { foodId } });
        } else {
          await tx.servingSize.upsert({
            where: { foodId },
            create: { foodId, amount: servingSize, unitId: servingSizeUnit },
            update: { amount: servingSize, unitId: servingSizeUnit },
          });
        }
      }
      if (dto.nutrients !== undefined) {
        await tx.foodNutrient.deleteMany({ where: { foodId } });
        await tx.foodNutrient.createMany({
          data: toNutrientRows(dto.nutrients).map((row) => ({
            ...row,
            foodId,
          })),
        });
      }
      return tx.food.findUniqueOrThrow({
        where: { foodId },
        include: FOOD_DETAIL_INCLUDE,
      });
    });
    return toFoodDetailDto(updated);
  }

  /** Deletes a user-defined food (and its nutrient rows). Refused while it is in a pantry. */
  async remove(userId: string, foodId: string): Promise<void> {
    await this.requireEditable(userId, foodId);

    const inPantries = await this.prisma.pantryFood.count({
      where: { foodId },
    });
    if (inPantries > 0) throw inUseConflict(inPantries);

    try {
      await this.prisma.food.delete({ where: { foodId } });
    } catch (error) {
      // Added to a pantry between the count and the delete.
      if (isPrismaError(error, PrismaErrorCode.ForeignKeyConstraint)) {
        throw inUseConflict();
      }
      throw error;
    }
  }

  /**
   * Only the creator may change a user-defined food. Invisible foods are 404;
   * USDA foods and other users' foods seen through a shared pantry are 403.
   */
  private async requireEditable(
    userId: string,
    foodId: string,
  ): Promise<
    Food & { servingSize: ServingSize | null; userFood: UserFood | null }
  > {
    const food = await this.prisma.food.findFirst({
      where: { AND: [{ foodId }, visibleFoodWhere(userId)] },
      include: { servingSize: true, userFood: true },
    });
    if (!food) throw new NotFoundException("Food not found");
    if (food.sourceType === FoodSourceType.USDA_BRANDED) {
      throw new ForbiddenException("USDA foods are read-only");
    }
    if (food.userFood?.createdBy !== userId) {
      throw new ForbiddenException(
        "Only the user who created this food can change it",
      );
    }
    return food;
  }

  private async assertReferencesExist(refs: {
    brandId: string | null;
    categoryId: string | null;
    servingSizeUnit: string | null;
    nutrients?: FoodNutrientInputDto[];
  }): Promise<void> {
    if (refs.brandId) {
      const brand = await this.prisma.brand.findUnique({
        where: { brandId: refs.brandId },
        select: { brandId: true },
      });
      if (!brand) throw new NotFoundException("Brand not found");
    }
    if (refs.categoryId) {
      const category = await this.prisma.category.findUnique({
        where: { categoryId: refs.categoryId },
        select: { categoryId: true },
      });
      if (!category) throw new NotFoundException("Category not found");
    }
    if (refs.servingSizeUnit) {
      const unit = await this.prisma.unit.findUnique({
        where: { unitId: refs.servingSizeUnit },
        select: { unitId: true },
      });
      if (!unit) throw new NotFoundException("Unit not found");
    }
    if (refs.nutrients?.length) {
      const ids = refs.nutrients.map((entry) => entry.nutrientId);
      const found = await this.prisma.nutrient.count({
        where: { nutrientId: { in: ids } },
      });
      if (found !== ids.length)
        throw new NotFoundException("Nutrient not found");
    }
  }
}

function assertServingSizePair(
  servingSize: string | null,
  servingSizeUnit: string | null,
): void {
  if ((servingSize === null) !== (servingSizeUnit === null)) {
    throw validationError(
      "servingSize",
      "servingSize and servingSizeUnitId must be provided (or cleared) together",
    );
  }
}

function toNutrientRows(
  nutrients: FoodNutrientInputDto[],
): { nutrientId: string; amount: string }[] {
  return nutrients.map(({ nutrientId, amount }) => ({ nutrientId, amount }));
}

function inUseConflict(pantryCount?: number): ConflictException {
  const where =
    pantryCount === undefined
      ? "a pantry"
      : pantryCount === 1
        ? "1 pantry"
        : `${pantryCount} pantries`;
  return new ConflictException(
    `This food is in ${where}; remove it from every pantry before deleting it`,
  );
}
