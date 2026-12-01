import type { Prisma } from "../../generated/prisma/client.js";

/**
 * Foods whose name has every word of a search, in any order and singular or
 * plural: USDA's "Beans, black" and "Egg, whole" are shown as "Black Beans"
 * and "Eggs", so people search for those.
 */
export function foodNameWhere(
  search: string | undefined,
): Prisma.FoodWhereInput {
  const words = (search ?? "")
    .split(/[\s,]+/)
    .filter(Boolean)
    .slice(0, 10);
  return {
    AND: words.map((word) => ({
      foodName: {
        contains: word.length > 3 ? word.replace(/s$/i, "") : word,
        mode: "insensitive" as const,
      },
    })),
  };
}
