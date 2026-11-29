import {
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";

import {
  FoodSourceType,
  type Prisma,
  UsdaDataType,
} from "../../../generated/prisma/client.js";
import {
  isPrismaError,
  PrismaErrorCode,
} from "../../../prisma/prisma-errors.js";
import { PrismaService } from "../../../prisma/prisma.service.js";
import { FdcProductsService } from "../../products/fdc-products.service.js";
import { FdcClient, UsdaImportDisabledError } from "./fdc.client.js";
import { toUsdaHttpError } from "./usda-errors.js";
import {
  mapFdcFood,
  toUsdaDataType,
  type UsdaFoodImport,
} from "./usda-food.mapper.js";

type Tx = Prisma.TransactionClient;

export interface ResolvedUsdaFood {
  foodId: string;
  /** true when the food was fetched from USDA during this call. */
  imported: boolean;
}

/**
 * Finds a USDA food by FoodData Central id: first in our database, then (if
 * missing) by importing it. Foundation / SR Legacy foods in the local copy
 * (fdc_product) are imported from it completely. Branded foods are fetched
 * from the FDC API for their nutrients; without an API key, a branded food
 * in the local copy is imported without nutrients instead.
 */
@Injectable()
export class UsdaFoodsService {
  private readonly logger = new Logger(UsdaFoodsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly fdc: FdcClient,
    private readonly products: FdcProductsService,
  ) {}

  async findOrImport(fdcId: number): Promise<ResolvedUsdaFood> {
    const local = await this.findLocal(fdcId);
    if (local) return { foodId: local, imported: false };

    const plan = await this.planImport(fdcId);

    try {
      const foodId = await this.prisma.$transaction(
        (tx) => this.writeFood(tx, plan),
        { timeout: 15_000 },
      );
      this.logger.log({ fdcId, foodId }, "Imported USDA food");
      return { foodId, imported: true };
    } catch (error) {
      // Another request imported the same fdcId first: use that row.
      if (isPrismaError(error, PrismaErrorCode.UniqueConstraint)) {
        const raced = await this.findLocal(fdcId);
        if (raced) return { foodId: raced, imported: false };
      }
      throw error;
    }
  }

  private async findLocal(fdcId: number): Promise<string | null> {
    const row = await this.prisma.usdaFood.findUnique({
      where: { fdcId },
      select: { foodId: true },
    });
    return row?.foodId ?? null;
  }

  private async planImport(fdcId: number): Promise<UsdaFoodImport> {
    const local = await this.products.importPlan(fdcId);
    if (local && local.dataType !== UsdaDataType.BRANDED) return local;

    let fdcFood;
    try {
      fdcFood = await this.fdc.getFood(fdcId);
    } catch (error) {
      if (error instanceof UsdaImportDisabledError && local) return local;
      throw toUsdaHttpError(
        error,
        "This food isn't in the database and importing from USDA is not configured",
      );
    }
    if (!fdcFood) {
      throw new NotFoundException("No USDA food with that fdcId");
    }
    if (!toUsdaDataType(fdcFood.dataType)) {
      throw new UnprocessableEntityException({
        code: "UNSUPPORTED_USDA_FOOD",
        message: `Only USDA Branded, Foundation and SR Legacy foods can be imported (fdcId ${fdcId} is a ${fdcFood.dataType} food)`,
      });
    }
    return mapFdcFood(fdcFood);
  }

  /** Writes the food and its rows; reuses brands, units and nutrients by name. */
  private async writeFood(tx: Tx, plan: UsdaFoodImport): Promise<string> {
    const brandId = plan.brandName
      ? await this.findOrCreateBrand(tx, plan.brandName)
      : null;
    const categoryId = plan.categoryName
      ? await this.findOrCreateCategory(tx, plan.categoryName)
      : null;
    const servingUnitId = plan.serving
      ? await this.findOrCreateUnit(tx, plan.serving.unitName)
      : null;

    const nutrientRows: { nutrientId: string; amount: string }[] = [];
    for (const nutrient of plan.nutrients) {
      const unitId = await this.findOrCreateUnit(tx, nutrient.unitName);
      const nutrientId = await this.findOrCreateNutrient(
        tx,
        nutrient.nutrientName,
        unitId,
      );
      nutrientRows.push({ nutrientId, amount: nutrient.amount });
    }

    const food = await tx.food.create({
      data: {
        sourceType: FoodSourceType.USDA_BRANDED,
        foodName: plan.foodName,
        usdaFood: {
          create: {
            fdcId: plan.fdcId,
            dataType: plan.dataType,
            lastSyncedAt: new Date(),
          },
        },
        foodBrand: brandId ? { create: { brandId } } : undefined,
        barcode: plan.gtin ? { create: { gtin: plan.gtin } } : undefined,
        foodCategory: categoryId ? { create: { categoryId } } : undefined,
        servingSize:
          plan.serving && servingUnitId
            ? { create: { amount: plan.serving.amount, unitId: servingUnitId } }
            : undefined,
        nutrients: nutrientRows.length
          ? { createMany: { data: nutrientRows, skipDuplicates: true } }
          : undefined,
      },
      select: { foodId: true },
    });
    return food.foodId;
  }

  private async findOrCreateBrand(tx: Tx, brandName: string): Promise<string> {
    const existing = await tx.brand.findFirst({
      where: { brandName: { equals: brandName, mode: "insensitive" } },
      orderBy: { brandId: "asc" },
      select: { brandId: true },
    });
    if (existing) return existing.brandId;
    const created = await tx.brand.create({
      data: { brandName },
      select: { brandId: true },
    });
    return created.brandId;
  }

  /**
   * USDA categories are matched case-insensitively. A USDA category we don't
   * have yet (rarely used ones aren't preloaded) is added, so every category
   * still comes from USDA.
   */
  private async findOrCreateCategory(
    tx: Tx,
    categoryName: string,
  ): Promise<string> {
    const existing = await tx.category.findFirst({
      where: { categoryName: { equals: categoryName, mode: "insensitive" } },
      select: { categoryId: true },
    });
    if (existing) return existing.categoryId;
    const created = await tx.category.upsert({
      where: { categoryName },
      create: { categoryName },
      update: {},
      select: { categoryId: true },
    });
    return created.categoryId;
  }

  private async findOrCreateUnit(tx: Tx, unitName: string): Promise<string> {
    const existing = await tx.unit.findFirst({
      where: { unitName: { equals: unitName, mode: "insensitive" } },
      orderBy: { unitId: "asc" },
      select: { unitId: true },
    });
    if (existing) return existing.unitId;
    const created = await tx.unit.create({
      data: { unitName },
      select: { unitId: true },
    });
    return created.unitId;
  }

  private async findOrCreateNutrient(
    tx: Tx,
    nutrientName: string,
    unitId: string,
  ): Promise<string> {
    const existing = await tx.nutrient.findFirst({
      where: {
        nutrientName: { equals: nutrientName, mode: "insensitive" },
        unitId,
      },
      orderBy: { nutrientId: "asc" },
      select: { nutrientId: true },
    });
    if (existing) return existing.nutrientId;
    const created = await tx.nutrient.create({
      data: { nutrientName, unitId },
      select: { nutrientId: true },
    });
    return created.nutrientId;
  }
}
