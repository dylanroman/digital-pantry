/**
 * USDA FoodData Central branded-food categories (`brandedFoodCategory`) are
 * free text from brand owners and contain spelling variants of the same
 * category, e.g. "Fish – Unprepared/Unprocessed" (en dash),
 * "Fish - Unprepared/Unprocessed" and "Fish  Unprepared/Unprocessed" (dash
 * lost, double space). This normalizes them to one canonical name without
 * otherwise changing USDA's wording.
 */
export const MAX_CATEGORY_NAME_LENGTH = 100;

export function normalizeCategoryName(
  raw: string | null | undefined,
): string | null {
  if (typeof raw !== "string") return null;
  const name = raw
    .replace(/\s*[–—]\s*/g, " - ") // en/em dash -> " - "
    .replace(/(\S)[ \t]{2,}(?=\S)/g, "$1 - ") // "Fish  Prepared" -> "Fish - Prepared"
    .replace(/\s*-\s*(?=\S)/g, (match) => (match.includes(" ") ? " - " : "-")) // tidy spacing
    .replace(/\s+/g, " ")
    .trim();
  // Very long values are GS1 product-classification definitions that were
  // entered by mistake, not category names.
  if (!name || name.length > MAX_CATEGORY_NAME_LENGTH) return null;
  return name;
}

/** Case-insensitive identity for matching a USDA category to a stored one. */
export function categoryKey(name: string): string {
  return name.toLowerCase();
}
