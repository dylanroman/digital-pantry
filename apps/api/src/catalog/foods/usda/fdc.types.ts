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
  /** Branded foods: serving size in `servingSizeUnit` (e.g. 20 GRM). */
  servingSize?: number | null;
  /** "GRM"/"g" for grams, "MLT"/"ml" for millilitres, ... */
  servingSizeUnit?: string | null;
  /** Branded foods: amounts are per 100 g (or 100 ml) of the food. */
  foodNutrients?: FdcFoodNutrient[] | null;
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
