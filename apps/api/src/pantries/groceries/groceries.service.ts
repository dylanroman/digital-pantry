import { Injectable, NotFoundException } from "@nestjs/common";

import {
  FOOD_SUMMARY_INCLUDE,
  FoodSummaryRow,
  toFoodSummaryDto,
} from "../../catalog/foods/dto/food.dto.js";
import {
  Paginated,
  PaginationQueryDto,
  toSkipTake,
} from "../../common/dto/pagination.dto.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { PrismaErrorCode, isPrismaError } from "../../prisma/prisma-errors.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { PantryAccessService } from "../pantry-access.service.js";
import {
  GroceryIngredientDto,
  GroceryItemDto,
  UpdateGroceryItemDto,
} from "./dto/grocery-item.dto.js";

const INCLUDE = {
  pantry: { select: { pantryName: true } },
  food: { include: FOOD_SUMMARY_INCLUDE },
} as const;
const NOT_ON_LIST = "Food not found on this pantry's grocery list";

const INCLUDE_INGREDIENT = {
  pantry: { select: { pantryName: true } },
  ingredient: { select: { ingredientName: true } },
} as const;

function toGroceryIngredientDto(row: {
  pantryId: string;
  ingredientId: string;
  checked: boolean;
  pantry: { pantryName: string };
  ingredient: { ingredientName: string };
}): GroceryIngredientDto {
  return {
    pantryId: row.pantryId,
    pantryName: row.pantry.pantryName,
    ingredientId: row.ingredientId,
    ingredientName: row.ingredient.ingredientName,
    checked: row.checked,
  };
}

function toGroceryItemDto(row: {
  pantryId: string;
  foodId: string;
  checked: boolean;
  pantry: { pantryName: string };
  food: FoodSummaryRow;
}): GroceryItemDto {
  return {
    pantryId: row.pantryId,
    pantryName: row.pantry.pantryName,
    foodId: row.foodId,
    checked: row.checked,
    food: toFoodSummaryDto(row.food),
  };
}

/**
 * Each pantry's grocery list: foods that were taken out of it. Every pantry
 * member (owner included) shares the list. Non-members get 404.
 */
@Injectable()
export class GroceriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: PantryAccessService,
  ) {}

  /** The lists of every pantry the caller owns or belongs to. */
  async list(
    userId: string,
    query: PaginationQueryDto,
  ): Promise<Paginated<GroceryItemDto>> {
    const where: Prisma.GroceryItemWhereInput = {
      pantry: { OR: [{ ownerId: userId }, { members: { some: { userId } } }] },
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.groceryItem.count({ where }),
      this.prisma.groceryItem.findMany({
        where,
        include: INCLUDE,
        orderBy: [
          { pantry: { pantryName: "asc" } },
          { pantryId: "asc" },
          { food: { foodName: "asc" } },
          { foodId: "asc" },
        ],
        ...toSkipTake(query),
      }),
    ]);
    return Paginated.of(rows.map(toGroceryItemDto), total, query);
  }

  async update(
    userId: string,
    pantryId: string,
    foodId: string,
    dto: UpdateGroceryItemDto,
  ): Promise<GroceryItemDto> {
    await this.access.requireMember(pantryId, userId);
    try {
      const row = await this.prisma.groceryItem.update({
        where: { pantryId_foodId: { pantryId, foodId } },
        data: { checked: dto.checked },
        include: INCLUDE,
      });
      return toGroceryItemDto(row);
    } catch (error) {
      if (isPrismaError(error, PrismaErrorCode.RecordNotFound)) {
        throw new NotFoundException(NOT_ON_LIST);
      }
      throw error;
    }
  }

  async remove(
    userId: string,
    pantryId: string,
    foodId: string,
  ): Promise<void> {
    await this.access.requireMember(pantryId, userId);
    const { count } = await this.prisma.groceryItem.deleteMany({
      where: { pantryId, foodId },
    });
    if (count === 0) throw new NotFoundException(NOT_ON_LIST);
  }

  /** Ingredients that recipes need, on every list the caller can see. */
  async listIngredients(
    userId: string,
    query: PaginationQueryDto,
  ): Promise<Paginated<GroceryIngredientDto>> {
    const where: Prisma.GroceryIngredientWhereInput = {
      pantry: { OR: [{ ownerId: userId }, { members: { some: { userId } } }] },
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.groceryIngredient.count({ where }),
      this.prisma.groceryIngredient.findMany({
        where,
        include: INCLUDE_INGREDIENT,
        orderBy: [
          { pantry: { pantryName: "asc" } },
          { pantryId: "asc" },
          { ingredient: { ingredientName: "asc" } },
        ],
        ...toSkipTake(query),
      }),
    ]);
    return Paginated.of(rows.map(toGroceryIngredientDto), total, query);
  }

  async updateIngredient(
    userId: string,
    pantryId: string,
    ingredientId: string,
    dto: UpdateGroceryItemDto,
  ): Promise<GroceryIngredientDto> {
    await this.access.requireMember(pantryId, userId);
    try {
      const row = await this.prisma.groceryIngredient.update({
        where: { pantryId_ingredientId: { pantryId, ingredientId } },
        data: { checked: dto.checked },
        include: INCLUDE_INGREDIENT,
      });
      return toGroceryIngredientDto(row);
    } catch (error) {
      if (isPrismaError(error, PrismaErrorCode.RecordNotFound)) {
        throw new NotFoundException(NOT_ON_LIST);
      }
      throw error;
    }
  }

  async removeIngredient(
    userId: string,
    pantryId: string,
    ingredientId: string,
  ): Promise<void> {
    await this.access.requireMember(pantryId, userId);
    const { count } = await this.prisma.groceryIngredient.deleteMany({
      where: { pantryId, ingredientId },
    });
    if (count === 0) throw new NotFoundException(NOT_ON_LIST);
  }

  /** Empties the pantry's list; an empty list is fine. */
  async removeAll(userId: string, pantryId: string): Promise<void> {
    await this.access.requireMember(pantryId, userId);
    await this.prisma.$transaction([
      this.prisma.groceryItem.deleteMany({ where: { pantryId } }),
      this.prisma.groceryIngredient.deleteMany({ where: { pantryId } }),
    ]);
  }
}

/** A food was taken out of the pantry: put it on the list, not ticked off. */
export async function addToGroceryList(
  tx: Prisma.TransactionClient,
  pantryId: string,
  foodId: string,
): Promise<void> {
  await tx.groceryItem.upsert({
    where: { pantryId_foodId: { pantryId, foodId } },
    create: { pantryId, foodId },
    update: { checked: false },
  });
}

/** Foods were put in the pantry, so they're no longer needed. */
export async function takeOffGroceryList(
  tx: Prisma.TransactionClient,
  pantryId: string,
  foodIds: string[],
): Promise<void> {
  await tx.groceryItem.deleteMany({
    where: { pantryId, foodId: { in: foodIds } },
  });
}
