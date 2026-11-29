import { Prisma, UsdaDataType } from "../../../generated/prisma/client.js";
import { normalizeCategoryName } from "../../categories/category-name.js";
import { toGtin14 } from "../../products/gtin.js";

/** Everything needed to write one USDA food into our tables. */
export interface UsdaFoodImport {
  fdcId: number;
  /** Which FDC dataset the food comes from. */
  dataType: UsdaDataType;
  foodName: string;
  brandName: string | null;
  /** Barcode as a 14-digit GTIN (branded foods), if known. */
  gtin: string | null;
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

/** True for nutrient units we understand (g, mg, µg, kcal, kJ, IU). */
export function isKnownUnit(raw: string): boolean {
  return raw.trim().toLowerCase() in UNIT_ALIASES;
}

/** FDC dataType strings -> our enum; other datasets (e.g. Survey) are unsupported. */
const DATA_TYPES: Record<string, UsdaDataType> = {
  branded: UsdaDataType.BRANDED,
  foundation: UsdaDataType.FOUNDATION,
  "sr legacy": UsdaDataType.SR_LEGACY,
  // Bulk-download spellings (food.csv data_type).
  branded_food: UsdaDataType.BRANDED,
  foundation_food: UsdaDataType.FOUNDATION,
  sr_legacy_food: UsdaDataType.SR_LEGACY,
};

export function toUsdaDataType(
  raw: string | null | undefined,
): UsdaDataType | null {
  return raw ? (DATA_TYPES[raw.trim().toLowerCase()] ?? null) : null;
}

/** Generic foods without a usable portion are measured per 100 g. */
export const DEFAULT_GENERIC_SERVING_GRAMS = 100;

/**
 * Picks the serving for a Foundation / SR Legacy food from its household
 * portions: a "medium" one, then a standard serving ("NLEA serving",
 * "serving"), then the first by sequence. Returns grams, or null.
 */
export function chooseServingGrams(
  portions: {
    gramWeight?: number | null;
    sequenceNumber?: number | null;
    portionDescription?: string | null;
    modifier?: string | null;
  }[],
): number | null {
  const usable = portions
    .filter(
      (p) =>
        typeof p.gramWeight === "number" &&
        Number.isFinite(p.gramWeight) &&
        p.gramWeight > 0,
    )
    .sort(
      (a, b) =>
        (a.sequenceNumber ?? Number.MAX_SAFE_INTEGER) -
        (b.sequenceNumber ?? Number.MAX_SAFE_INTEGER),
    );
  const label = (p: (typeof usable)[number]) =>
    `${p.portionDescription ?? ""} ${p.modifier ?? ""}`.toLowerCase();
  const pick =
    usable.find((p) => /\bmedium\b/.test(label(p))) ??
    usable.find((p) => /\bserving\b/.test(label(p))) ??
    usable[0];
  return pick?.gramWeight ?? null;
}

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
  dataType?: string | null;
  brandName?: string | null;
  brandOwner?: string | null;
  brandedFoodCategory?: string | null;
  gtinUpc?: string | null;
  foodCategory?: string | { description?: string } | null;
  servingSize?: number | null;
  servingSizeUnit?: string | null;
  foodPortions?: Parameters<typeof chooseServingGrams>[0] | null;
  foodNutrients?:
    | {
        amount?: number | null;
        nutrient?: { name?: string; unitName?: string } | null;
      }[]
    | null;
}): UsdaFoodImport {
  const dataType = toUsdaDataType(fdc.dataType) ?? UsdaDataType.BRANDED;
  const generic = dataType !== UsdaDataType.BRANDED;
  const brandName = generic ? null : fdcBrandName(fdc);

  // Branded foods state a serving; generic foods have household portions
  // (or nothing, in which case nutrients are shown per 100 g).
  const serving = generic
    ? fdcServing(
        chooseServingGrams(fdc.foodPortions ?? []) ??
          (fdc.servingSize && /^(g|grm)$/i.test(fdc.servingSizeUnit ?? "")
            ? fdc.servingSize
            : DEFAULT_GENERIC_SERVING_GRAMS),
        "g",
      )
    : fdcServing(fdc.servingSize, fdc.servingSizeUnit);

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
      if (!name || !rawUnit || !isKnownUnit(rawUnit)) continue;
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
    dataType,
    foodName: fdc.description.trim(),
    gtin: !generic && fdc.gtinUpc ? toGtin14(fdc.gtinUpc) : null,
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
