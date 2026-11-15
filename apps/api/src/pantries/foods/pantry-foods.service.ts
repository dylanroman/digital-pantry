import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import {
  FOOD_SUMMARY_INCLUDE,
  FoodSummaryRow,
  toFoodSummaryDto,
} from "../../catalog/foods/dto/food.dto";
import { visibleFoodWhere } from "../../catalog/foods/food-access";
import { UsdaFoodsService } from "../../catalog/foods/usda/usda-foods.service";
import { validationError } from "../../common/validation/validation-exception.factory";
import { Paginated, toSkipTake } from "../../common/dto/pagination.dto";
import {
  decimalToString,
  DecimalLike,
  toDecimal,
} from "../../common/utils/decimal";
import { Prisma } from "../../generated/prisma/client";
import { PrismaErrorCode, isPrismaError } from "../../prisma/prisma-errors";
import { PrismaService } from "../../prisma/prisma.service";
import { PantryAccessService } from "../pantry-access.service";
import {
  AddPantryFoodDto,
  ConsumePantryFoodDto,
  ConsumeResultDto,
  ListPantryFoodsQueryDto,
  PantryFoodDto,
  QUANTITY_SCALE,
  UpdatePantryFoodDto,
} from "./dto/pantry-food.dto";

const INCLUDE_FOOD = {
  food: { include: FOOD_SUMMARY_INCLUDE },
  note: { select: { note: true } },
} as const;
const NOT_IN_PANTRY = "Food not found in this pantry";

function toPantryFoodDto(row: {
  pantryId: string;
  foodId: string;
  quantity: DecimalLike;
  food: FoodSummaryRow;
  note: { note: string } | null;
}): PantryFoodDto {
  return {
    pantryId: row.pantryId,
    foodId: row.foodId,
    quantity: decimalToString(row.quantity, QUANTITY_SCALE),
    notes: row.note?.note ?? null,
    food: toFoodSummaryDto(row.food),
  };
}

/**
 * Pantry inventory. Every pantry member (owner included) can view, add,
 * update, consume, and remove foods. Non-members get 404.
 */
@Injectable()
export class PantryFoodsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: PantryAccessService,
    private readonly usdaFoods: UsdaFoodsService,
  ) {}

  async list(
    userId: string,
    pantryId: string,
    query: ListPantryFoodsQueryDto,
  ): Promise<Paginated<PantryFoodDto>> {
    await this.access.requireMember(pantryId, userId);

    const where: Prisma.PantryFoodWhereInput = {
      pantryId,
      food: {
        foodName: query.search
          ? { contains: query.search, mode: "insensitive" }
          : undefined,
        foodBrand: query.brandId ? { brandId: query.brandId } : undefined,
        foodCategory: query.categoryId
          ? { categoryId: query.categoryId }
          : undefined,
      },
    };
    const orderBy: Prisma.PantryFoodOrderByWithRelationInput[] =
      query.sortBy === "quantity"
        ? [{ quantity: query.sortOrder }, { foodId: "asc" }]
        : [{ food: { foodName: query.sortOrder } }, { foodId: "asc" }];

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.pantryFood.count({ where }),
      this.prisma.pantryFood.findMany({
        where,
        include: INCLUDE_FOOD,
        orderBy,
        ...toSkipTake(query),
      }),
    ]);
    return Paginated.of(rows.map(toPantryFoodDto), total, query);
  }

  async get(
    userId: string,
    pantryId: string,
    foodId: string,
  ): Promise<PantryFoodDto> {
    await this.access.requireMember(pantryId, userId);
    const row = await this.prisma.pantryFood.findUnique({
      where: { pantryId_foodId: { pantryId, foodId } },
      include: INCLUDE_FOOD,
    });
    if (!row) throw new NotFoundException(NOT_IN_PANTRY);
    return toPantryFoodDto(row);
  }

  /** (pantry_id, food_id) is the primary key, so a food can only be added once. */
  async add(
    userId: string,
    pantryId: string,
    dto: AddPantryFoodDto,
  ): Promise<PantryFoodDto> {
    if ((dto.foodId === undefined) === (dto.fdcId === undefined)) {
      throw validationError("foodId", "Provide exactly one of foodId or fdcId");
    }
    await this.access.requireMember(pantryId, userId);

    // By fdcId: use the local USDA food if we have it, otherwise import it
    // from USDA FoodData Central first.
    const foodId =
      dto.fdcId !== undefined
        ? (await this.usdaFoods.findOrImport(dto.fdcId)).foodId
        : dto.foodId!;

    // USDA foods, the caller's own foods, and foods already shared with them
    // through a pantry can be added. Anything else looks like it doesn't exist.
    const food = await this.prisma.food.findFirst({
      where: { AND: [{ foodId }, visibleFoodWhere(userId)] },
      select: { foodId: true },
    });
    if (!food) throw new NotFoundException("Food not found");

    try {
      const row = await this.prisma.pantryFood.create({
        data: {
          pantryId,
          foodId,
          quantity: dto.quantity,
          note: dto.notes ? { create: { note: dto.notes } } : undefined,
        },
        include: INCLUDE_FOOD,
      });
      return toPantryFoodDto(row);
    } catch (error) {
      if (isPrismaError(error, PrismaErrorCode.UniqueConstraint)) {
        throw new ConflictException(
          "This food is already in the pantry; use PATCH to change its quantity",
        );
      }
      if (isPrismaError(error, PrismaErrorCode.ForeignKeyConstraint)) {
        // Pantry or food was deleted between the checks and the insert.
        throw new NotFoundException("Food not found");
      }
      throw error;
    }
  }

  /** Sets the absolute quantity. 0 is allowed and keeps the row. */
  /**
   * Sets the absolute quantity and/or the note. A null or blank note removes
   * it; quantity 0 is allowed and keeps the row.
   */
  async update(
    userId: string,
    pantryId: string,
    foodId: string,
    dto: UpdatePantryFoodDto,
  ): Promise<PantryFoodDto> {
    if (dto.quantity === undefined && dto.notes === undefined) {
      throw validationError("body", "Provide quantity and/or notes");
    }
    await this.access.requireMember(pantryId, userId);

    const row = await this.prisma.$transaction(async (tx) => {
      const key = { pantryId_foodId: { pantryId, foodId } };
      const existing = await tx.pantryFood.findUnique({
        where: key,
        select: { foodId: true },
      });
      if (!existing) throw new NotFoundException(NOT_IN_PANTRY);

      if (dto.quantity !== undefined) {
        await tx.pantryFood.update({
          where: key,
          data: { quantity: dto.quantity },
        });
      }
      if (dto.notes !== undefined) {
        if (dto.notes === null || dto.notes === "") {
          await tx.pantryFoodNote.deleteMany({ where: { pantryId, foodId } });
        } else {
          await tx.pantryFoodNote.upsert({
            where: key,
            create: { pantryId, foodId, note: dto.notes },
            update: { note: dto.notes },
          });
        }
      }
      return tx.pantryFood.findUniqueOrThrow({
        where: key,
        include: INCLUDE_FOOD,
      });
    });
    return toPantryFoodDto(row);
  }

  async remove(
    userId: string,
    pantryId: string,
    foodId: string,
  ): Promise<void> {
    await this.access.requireMember(pantryId, userId);
    const { count } = await this.prisma.pantryFood.deleteMany({
      where: { pantryId, foodId },
    });
    if (count === 0) throw new NotFoundException(NOT_IN_PANTRY);
  }

  /**
   * Subtracts `amount` atomically. Consuming more than is available is a 409.
   * When the quantity reaches exactly 0 the PantryFood row is deleted
   * (`removed: true`), since the ERD has no field for "empty" items.
   */
  async consume(
    userId: string,
    pantryId: string,
    foodId: string,
    dto: ConsumePantryFoodDto,
  ): Promise<ConsumeResultDto> {
    await this.access.requireMember(pantryId, userId);
    const amount = toDecimal(dto.amount);

    return this.prisma.$transaction(async (tx) => {
      const current = await tx.pantryFood.findUnique({
        where: { pantryId_foodId: { pantryId, foodId } },
      });
      if (!current) throw new NotFoundException(NOT_IN_PANTRY);

      const insufficient = () =>
        new ConflictException(
          `Cannot consume ${decimalToString(amount, QUANTITY_SCALE)}; only ${decimalToString(current.quantity, QUANTITY_SCALE)} available`,
        );
      if (amount.greaterThan(current.quantity)) throw insufficient();

      // Conditional decrement: safe even if another request consumed concurrently.
      const { count } = await tx.pantryFood.updateMany({
        where: { pantryId, foodId, quantity: { gte: amount } },
        data: { quantity: { decrement: amount } },
      });
      if (count === 0) throw insufficient();

      const updated = await tx.pantryFood.findUniqueOrThrow({
        where: { pantryId_foodId: { pantryId, foodId } },
      });
      const removed = toDecimal(updated.quantity).isZero();
      if (removed) {
        await tx.pantryFood.delete({
          where: { pantryId_foodId: { pantryId, foodId } },
        });
      }

      return {
        pantryId,
        foodId,
        consumed: decimalToString(amount, QUANTITY_SCALE),
        quantity: decimalToString(updated.quantity, QUANTITY_SCALE),
        removed,
      };
    });
  }
}
