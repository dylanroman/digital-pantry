import { Prisma } from "../../../generated/prisma/client";
import { normalizeCategoryName } from "../../categories/category-name";

/** Everything needed to write one USDA food into our tables. */
export interface UsdaFoodImport {
  fdcId: number;
  foodName: string;
  brandName: string | null;
  /** Normalized USDA branded-food category, if any. */
  categoryName: string | null;
  /** Serving size (DECIMAL(10,3) string) and our unit name, if usable. */
  serving: { amount: string; unitName: string } | null;
  /** Amounts per serving (DECIMAL(14,4) strings). */
  nutrients: { nutrientName: string; unitName: string; amount: string }[];
}

/** FDC unit codes -> the unit names used in our `unit` table. */
const UNIT_ALIASES: Record<string, string> = {
  g: "g",
  grm: "g",
  gm: "g",
  gram: "g",
  grams: "g",
  ml: "ml",
  mlt: "ml",
  milliliter: "ml",
  millilitre: "ml",
  mg: "mg",
  mgm: "mg",
  ug: "µg",
  µg: "µg",
  mcg: "µg",
  kcal: "kcal",
  kj: "kJ",
  iu: "IU",
};

export function normalizeUnitName(raw: string): string {
  const key = raw.trim().toLowerCase();
  return UNIT_ALIASES[key] ?? raw.trim();
}

const MAX_SERVING = new Prisma.Decimal("9999999.999"); // DECIMAL(10,3)
const MAX_NUTRIENT = new Prisma.Decimal("9999999999.9999"); // DECIMAL(14,4)

/**
 * Maps an FDC branded food to our model.
 *
 * FDC reports branded-food nutrient amounts per 100 g (or 100 ml); our
 * `food_nutrient.amount` is per serving. Amounts are converted with
 * `amount × servingSize / 100`, which is only possible when the serving is in
 * grams or millilitres. Otherwise the food is imported without nutrients.
 */
export function mapFdcFood(fdc: {
  fdcId: number;
  description: string;
  brandName?: string | null;
  brandOwner?: string | null;
  brandedFoodCategory?: string | null;
  foodCategory?: string | { description?: string } | null;
  servingSize?: number | null;
  servingSizeUnit?: string | null;
  foodNutrients?:
    | {
        amount?: number | null;
        nutrient?: { name?: string; unitName?: string } | null;
      }[]
    | null;
}): UsdaFoodImport {
  const brandName = fdcBrandName(fdc);

  const serving = fdcServing(fdc.servingSize, fdc.servingSizeUnit);

  const per100 =
    serving && (serving.unitName === "g" || serving.unitName === "ml")
      ? new Prisma.Decimal(serving.amount).dividedBy(100)
      : null;

  const nutrients: UsdaFoodImport["nutrients"] = [];
  if (per100) {
    const seen = new Set<string>();
    for (const entry of fdc.foodNutrients ?? []) {
      const name = entry.nutrient?.name?.trim();
      const rawUnit = entry.nutrient?.unitName?.trim();
      if (!name || !rawUnit) continue;
      if (typeof entry.amount !== "number" || !Number.isFinite(entry.amount))
        continue;
      if (entry.amount < 0) continue;

      const unitName = normalizeUnitName(rawUnit);
      const key = `${name.toLowerCase()}|${unitName.toLowerCase()}`;
      if (seen.has(key)) continue;

      const amount = new Prisma.Decimal(entry.amount)
        .times(per100)
        .toDecimalPlaces(4);
      if (amount.greaterThan(MAX_NUTRIENT)) continue;

      seen.add(key);
      nutrients.push({
        nutrientName: name,
        unitName,
        amount: amount.toFixed(4),
      });
    }
  }

  return {
    fdcId: fdc.fdcId,
    foodName: fdc.description.trim(),
    brandName,
    categoryName: fdcCategoryName(fdc),
    serving,
    nutrients,
  };
}

/** The category from a full FDC record (or a search hit), normalized. */
export function fdcCategoryName(fdc: {
  brandedFoodCategory?: string | null;
  foodCategory?: string | { description?: string } | null;
}): string | null {
  const raw =
    fdc.brandedFoodCategory ??
    (typeof fdc.foodCategory === "string"
      ? fdc.foodCategory
      : fdc.foodCategory?.description);
  return normalizeCategoryName(raw);
}

/** A usable serving size (DECIMAL(10,3) string + normalized unit), or null. */
export function fdcServing(
  servingSize: number | null | undefined,
  servingSizeUnit: string | null | undefined,
): UsdaFoodImport["serving"] {
  if (
    typeof servingSize !== "number" ||
    !Number.isFinite(servingSize) ||
    servingSize <= 0 ||
    !servingSizeUnit?.trim()
  ) {
    return null;
  }
  const amount = new Prisma.Decimal(servingSize).toDecimalPlaces(3);
  if (amount.lessThanOrEqualTo(0) || amount.greaterThan(MAX_SERVING))
    return null;
  return {
    amount: amount.toFixed(3),
    unitName: normalizeUnitName(servingSizeUnit),
  };
}

/** brandName, falling back to brandOwner. */
export function fdcBrandName(fdc: {
  brandName?: string | null;
  brandOwner?: string | null;
}): string | null {
  return (
    [fdc.brandName, fdc.brandOwner]
      .map((name) => name?.trim())
      .find((name): name is string => !!name) ?? null
  );
}
