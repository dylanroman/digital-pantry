import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import {
  FOOD_SUMMARY_INCLUDE,
  FoodSummaryRow,
  toFoodSummaryDto,
} from "../../catalog/foods/dto/food.dto.js";
import { visibleFoodWhere } from "../../catalog/foods/food-access.js";
import { UsdaFoodsService } from "../../catalog/foods/usda/usda-foods.service.js";
import { barcodeCandidates } from "../../catalog/products/gtin.js";
import { validationError } from "../../common/validation/validation-exception.factory.js";
import { Paginated, toSkipTake } from "../../common/dto/pagination.dto.js";
import {
  decimalToString,
  DecimalLike,
  toDecimal,
} from "../../common/utils/decimal.js";
import { Prisma } from "../../generated/prisma/client.js";
import { PrismaErrorCode, isPrismaError } from "../../prisma/prisma-errors.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import {
  addToGroceryList,
  takeOffGroceryList,
} from "../groceries/groceries.service.js";
import { PantryAccessService } from "../pantry-access.service.js";
import { IngredientsService } from "../../recipes/ingredients.service.js";
import { receiptLineKey } from "../../receipts/receipt-text.js";
import {
  AddPantryFoodDto,
  BulkAddPantryFoodsDto,
  ConsumePantryFoodDto,
  ConsumeResultDto,
  ListPantryFoodsQueryDto,
  PantryFoodDto,
  QUANTITY_SCALE,
  UpdatePantryFoodDto,
} from "./dto/pantry-food.dto.js";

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
 * update, consume, and remove foods. Non-members get 404. A food taken out of
 * the pantry goes on its grocery list; adding it back takes it off.
 */
@Injectable()
export class PantryFoodsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: PantryAccessService,
    private readonly usdaFoods: UsdaFoodsService,
    private readonly ingredients: IngredientsService,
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

  /**
   * Pantry items with this barcode (usually one), e.g. to use up or remove
   * a package you scanned. A food matches by its stored barcode, or because
   * it's the USDA product with that barcode in the local copy.
   */
  async findByBarcode(
    userId: string,
    pantryId: string,
    code: string,
  ): Promise<PantryFoodDto[]> {
    await this.access.requireMember(pantryId, userId);
    const gtins = barcodeCandidates(code);
    if (gtins.length === 0) return [];
    const products = await this.prisma.fdcProductGtin.findMany({
      where: { gtin: { in: gtins } },
      select: { fdcId: true },
    });
    const rows = await this.prisma.pantryFood.findMany({
      where: {
        pantryId,
        food: {
          OR: [
            { barcode: { gtin: { in: gtins } } },
            ...(products.length
              ? [{ usdaFood: { fdcId: { in: products.map((p) => p.fdcId) } } }]
              : []),
          ],
        },
      },
      include: INCLUDE_FOOD,
      orderBy: [{ food: { foodName: "asc" } }, { foodId: "asc" }],
    });
    return rows.map(toPantryFoodDto);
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
      const row = await this.prisma.$transaction(async (tx) => {
        const created = await tx.pantryFood.create({
          data: {
            pantryId,
            foodId,
            quantity: dto.quantity,
            note: dto.notes ? { create: { note: dto.notes } } : undefined,
          },
          include: INCLUDE_FOOD,
        });
        await takeOffGroceryList(tx, pantryId, [foodId]);
        await this.ingredients.takeOffGroceryList(tx, pantryId, [foodId]);
        return created;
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

  /**
   * Adds several foods at once (e.g. from a receipt). Unlike `add`, a food
   * already in the pantry has the amount added to its quantity, and the same
   * food listed twice is added once with the amounts summed. USDA foods given
   * by fdcId are imported first. Receipt lines are remembered for matching.
   */
  async addMany(
    userId: string,
    pantryId: string,
    dto: BulkAddPantryFoodsDto,
  ): Promise<PantryFoodDto[]> {
    dto.items.forEach((item, index) => {
      if ((item.foodId === undefined) === (item.fdcId === undefined)) {
        throw validationError(
          `items.${index}.foodId`,
          "Provide exactly one of foodId or fdcId",
        );
      }
    });
    await this.access.requireMember(pantryId, userId);

    // Resolve fdcIds (local first, imported if missing), one at a time to
    // spare the FDC rate limit.
    const items: { foodId: string; quantity: string; receiptLine?: string }[] =
      [];
    for (const item of dto.items) {
      const foodId =
        item.fdcId !== undefined
          ? (await this.usdaFoods.findOrImport(item.fdcId)).foodId
          : item.foodId!;
      items.push({
        foodId,
        quantity: item.quantity,
        receiptLine: item.receiptLine,
      });
    }

    const foodIds = [...new Set(items.map((item) => item.foodId))];
    const visible = await this.prisma.food.findMany({
      where: { AND: [{ foodId: { in: foodIds } }, visibleFoodWhere(userId)] },
      select: { foodId: true },
    });
    const visibleIds = new Set(visible.map((food) => food.foodId));
    const missing = items.findIndex((item) => !visibleIds.has(item.foodId));
    if (missing >= 0) {
      throw new NotFoundException(`Food not found (items.${missing})`);
    }

    const totals = new Map<string, Prisma.Decimal>();
    for (const item of items) {
      const current = totals.get(item.foodId) ?? toDecimal("0");
      totals.set(item.foodId, current.plus(toDecimal(item.quantity)));
    }
    const remembered = new Map<string, string>();
    for (const item of items) {
      const key = item.receiptLine ? receiptLineKey(item.receiptLine) : null;
      if (key) remembered.set(key, item.foodId);
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        for (const [foodId, amount] of totals) {
          await tx.pantryFood.upsert({
            where: { pantryId_foodId: { pantryId, foodId } },
            create: { pantryId, foodId, quantity: amount },
            update: { quantity: { increment: amount } },
          });
        }
        await takeOffGroceryList(tx, pantryId, foodIds);
        await this.ingredients.takeOffGroceryList(tx, pantryId, foodIds);
        for (const [lineKey, foodId] of remembered) {
          await tx.receiptLineMatch.upsert({
            where: { userId_lineKey: { userId, lineKey } },
            create: { userId, lineKey, foodId },
            update: { foodId, confirmedAt: new Date() },
          });
        }
      });
    } catch (error) {
      if (isNumericOverflow(error)) {
        throw validationError(
          "items",
          "The new quantity would be larger than 999999999.999",
        );
      }
      if (isPrismaError(error, PrismaErrorCode.ForeignKeyConstraint)) {
        throw new NotFoundException("Food not found");
      }
      throw error;
    }

    const rows = await this.prisma.pantryFood.findMany({
      where: { pantryId, foodId: { in: foodIds } },
      include: INCLUDE_FOOD,
      orderBy: [{ food: { foodName: "asc" } }, { foodId: "asc" }],
    });
    return rows.map(toPantryFoodDto);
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
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.pantryFood.deleteMany({
        where: { pantryId, foodId },
      });
      if (count === 0) throw new NotFoundException(NOT_IN_PANTRY);
      await addToGroceryList(tx, pantryId, foodId);
    });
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
        await addToGroceryList(tx, pantryId, foodId);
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

/** Postgres "numeric field overflow" (22003), e.g. DECIMAL(12,3) exceeded. */
function isNumericOverflow(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  if (error.code === "P2020") return true; // value out of range
  const meta = error.meta as
    { driverAdapterError?: { cause?: Record<string, unknown> } } | undefined;
  const cause = meta?.driverAdapterError?.cause;
  return (
    cause?.originalCode === "22003" ||
    cause?.code === "22003" ||
    /numeric field overflow/i.test(error.message)
  );
}
