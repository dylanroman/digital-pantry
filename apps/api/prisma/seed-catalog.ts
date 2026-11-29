import {
  FoodSourceType,
  type PrismaClient,
} from "../src/generated/prisma/client.js";
import usdaCategories from "./data/usda-branded-food-categories.json" with { type: "json" };
import { BRANDS, FOODS, NUTRIENTS, UNITS } from "./seed-data.js";

/** Upserts the sample catalog. Safe to run repeatedly. */
export async function seedCatalog(prisma: PrismaClient): Promise<void> {
  await prisma.$transaction(async (tx) => {
    for (const unit of Object.values(UNITS)) {
      await tx.unit.upsert({
        where: { unitId: unit.unitId },
        create: unit,
        update: { unitName: unit.unitName },
      });
    }

    for (const brand of Object.values(BRANDS)) {
      await tx.brand.upsert({
        where: { brandId: brand.brandId },
        create: brand,
        update: { brandName: brand.brandName },
      });
    }

    for (const nutrient of Object.values(NUTRIENTS)) {
      await tx.nutrient.upsert({
        where: { nutrientId: nutrient.nutrientId },
        create: nutrient,
        update: {
          nutrientName: nutrient.nutrientName,
          unitId: nutrient.unitId,
        },
      });
    }

    // USDA categories normally come from the migration; re-adding them keeps
    // the seed working on databases created another way.
    await tx.category.createMany({
      data: usdaCategories.categories.map(({ name }) => ({
        categoryName: name,
      })),
      skipDuplicates: true,
    });

    // Sample foods stand in for USDA FoodData Central branded foods. The
    // "sync" time is when the seed ran (usda_food.last_synced_at is required).
    const syncedAt = new Date();
    for (const {
      foodId,
      foodName,
      fdcId,
      brandId,
      nutrients,
      servingSize,
      servingSizeUnit,
      category,
    } of Object.values(FOODS)) {
      const food = {
        foodId,
        foodName,
        sourceType: FoodSourceType.USDA_BRANDED,
      };
      await tx.food.upsert({ where: { foodId }, create: food, update: food });

      const { categoryId } = await tx.category.findUniqueOrThrow({
        where: { categoryName: category },
        select: { categoryId: true },
      });
      await tx.foodCategory.upsert({
        where: { foodId },
        create: { foodId, categoryId },
        update: { categoryId },
      });

      await tx.usdaFood.upsert({
        where: { foodId },
        create: { foodId, fdcId, lastSyncedAt: syncedAt },
        update: { fdcId, lastSyncedAt: syncedAt },
      });

      await tx.foodBrand.upsert({
        where: { foodId },
        create: { foodId, brandId },
        update: { brandId },
      });

      const serving = { amount: servingSize, unitId: servingSizeUnit };
      await tx.servingSize.upsert({
        where: { foodId },
        create: { foodId, ...serving },
        update: serving,
      });

      for (const [key, amount] of Object.entries(nutrients)) {
        const { nutrientId } = NUTRIENTS[key as keyof typeof NUTRIENTS];
        await tx.foodNutrient.upsert({
          where: { foodId_nutrientId: { foodId, nutrientId } },
          create: { foodId, nutrientId, amount },
          update: { amount },
        });
      }
    }
  });
}
