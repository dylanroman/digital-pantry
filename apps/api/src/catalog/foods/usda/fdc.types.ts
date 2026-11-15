/**
 * The subset of a USDA FoodData Central `GET /food/{fdcId}` response (full
 * format) that the importer reads. See https://fdc.nal.usda.gov/api-guide
 */
export interface FdcFoodNutrient {
  amount?: number | null;
  nutrient?: {
    id?: number;
    name?: string;
    unitName?: string;
  } | null;
}

export interface FdcFood {
  fdcId: number;
  description: string;
  /** "Branded", "Foundation", "SR Legacy", "Survey (FNDDS)", ... */
  dataType: string;
  brandName?: string | null;
  brandOwner?: string | null;
  /** Branded foods: barcode (UPC/EAN/GTIN), with inconsistent padding. */
  gtinUpc?: string | null;
  /** Branded foods: serving size in `servingSizeUnit` (e.g. 20 GRM). */
  servingSize?: number | null;
  /** "GRM"/"g" for grams, "MLT"/"ml" for millilitres, ... */
  servingSizeUnit?: string | null;
  /** Branded foods: the USDA branded-food category, e.g. "Cereal". */
  brandedFoodCategory?: string | null;
  /** Other data types use an object here; search results use a string. */
  foodCategory?: string | { description?: string } | null;
  /** Amounts are per 100 g (or 100 ml for some branded foods). */
  foodNutrients?: FdcFoodNutrient[] | null;
  /** Foundation / SR Legacy: household portions with their weight in grams. */
  foodPortions?: FdcFoodPortion[] | null;
}

export interface FdcFoodPortion {
  gramWeight?: number | null;
  sequenceNumber?: number | null;
  /** e.g. "Peeled" (Foundation) */
  portionDescription?: string | null;
  /** e.g. "medium (7\" to 7-7/8\" long)" (SR Legacy) */
  modifier?: string | null;
}

/** One hit from `GET /foods/search`. */
export interface FdcSearchFood {
  fdcId: number;
  description: string;
  dataType?: string;
  brandName?: string | null;
  brandOwner?: string | null;
  /** In search results the branded category is a plain string. */
  foodCategory?: string | null;
  servingSize?: number | null;
  servingSizeUnit?: string | null;
  householdServingFullText?: string | null;
  /** Barcode (UPC/EAN/GTIN), with inconsistent zero padding. */
  gtinUpc?: string | null;
}

export interface FdcSearchResult {
  totalHits: number;
  currentPage: number;
  totalPages: number;
  foods: FdcSearchFood[];
}

export function isFdcSearchResult(value: unknown): value is FdcSearchResult {
  if (typeof value !== "object" || value === null) return false;
  const result = value as Record<string, unknown>;
  return (
    typeof result.totalHits === "number" &&
    Array.isArray(result.foods) &&
    result.foods.every(
      (food) =>
        typeof food === "object" &&
        food !== null &&
        typeof (food as Record<string, unknown>).fdcId === "number" &&
        typeof (food as Record<string, unknown>).description === "string",
    )
  );
}

export function isFdcFood(value: unknown): value is FdcFood {
  if (typeof value !== "object" || value === null) return false;
  const food = value as Record<string, unknown>;
  return (
    typeof food.fdcId === "number" &&
    typeof food.description === "string" &&
    typeof food.dataType === "string"
  );
}
