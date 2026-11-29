import { FoodSourceType, type Prisma } from "../../generated/prisma/client.js";

/**
 * Foods a user may see:
 * - every USDA food,
 * - user-defined foods they created,
 * - user-defined foods in a pantry they own or belong to (so pantry members
 *   can see what someone else added).
 */
export function visibleFoodWhere(userId: string): Prisma.FoodWhereInput {
  return {
    OR: [
      { sourceType: FoodSourceType.USDA_BRANDED },
      { userFood: { createdBy: userId } },
      {
        pantries: {
          some: {
            pantry: {
              OR: [{ ownerId: userId }, { members: { some: { userId } } }],
            },
          },
        },
      },
    ],
  };
}
