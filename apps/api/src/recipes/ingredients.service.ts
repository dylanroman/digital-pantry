import { Injectable } from "@nestjs/common";

import type { Prisma } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { IngredientMatcher } from "./ingredient-names.js";

/** Aliases only change when recipes are loaded. */
const CACHE_MS = 10 * 60_000;

/** Which ingredients foods count as. */
@Injectable()
export class IngredientsService {
  private cached?: { matcher: Promise<IngredientMatcher>; until: number };

  constructor(private readonly prisma: PrismaService) {}

  /** The ingredients that are in stock in a pantry. */
  async inPantry(pantryId: string): Promise<string[]> {
    const foods = await this.prisma.pantryFood.findMany({
      where: { pantryId, quantity: { gt: 0 } },
      select: { food: { select: { foodName: true } } },
    });
    return this.match(foods.map((row) => row.food.foodName));
  }

  /** Takes ingredients off the grocery list that these foods count as. */
  async takeOffGroceryList(
    tx: Prisma.TransactionClient,
    pantryId: string,
    foodIds: string[],
  ): Promise<void> {
    const listed = await tx.groceryIngredient.count({ where: { pantryId } });
    if (listed === 0) return;
    const foods = await tx.food.findMany({
      where: { foodId: { in: foodIds } },
      select: { foodName: true },
    });
    await tx.groceryIngredient.deleteMany({
      where: {
        pantryId,
        ingredientId: { in: await this.match(foods.map((f) => f.foodName)) },
      },
    });
  }

  /** Reads the aliases again next time (tests). */
  forget(): void {
    this.cached = undefined;
  }

  private async match(names: string[]): Promise<string[]> {
    const matcher = await this.matcher();
    return [...new Set(names.flatMap((name) => matcher.match(name)))];
  }

  private matcher(): Promise<IngredientMatcher> {
    if (!this.cached || this.cached.until < Date.now()) {
      const matcher = this.prisma.ingredientAlias
        .findMany()
        .then(
          (rows) =>
            new IngredientMatcher(
              new Map(rows.map((row) => [row.alias, row.ingredientId])),
            ),
        );
      const entry = { matcher, until: Date.now() + CACHE_MS };
      this.cached = entry;
      matcher.then(
        // Nothing loaded yet: don't remember that.
        (m) => {
          if (m.size === 0 && this.cached === entry) this.forget();
        },
        () => {
          if (this.cached === entry) this.forget();
        },
      );
    }
    return this.cached.matcher;
  }
}
