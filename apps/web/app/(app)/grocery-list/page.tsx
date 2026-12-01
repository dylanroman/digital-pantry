import type { Metadata } from "next";

import {
  GroceryList,
  type GroceryEntry,
} from "@/components/groceries/grocery-list";
import { PageHeader } from "@/components/page-header";
import { serverGetAll } from "@/lib/api/server";
import type { GroceryIngredient, GroceryItem } from "@/lib/api/types";
import { distinctNames } from "@/lib/food-name";

export const metadata: Metadata = { title: "Grocery list" };

export default async function GroceryListPage() {
  const [foods, ingredients] = await Promise.all([
    serverGetAll<GroceryItem>("/grocery-items"),
    serverGetAll<GroceryIngredient>("/grocery-ingredients"),
  ]);
  const names = distinctNames(foods.map((item) => item.food));
  const items: GroceryEntry[] = [
    ...foods.map((item) => ({
      pantryId: item.pantryId,
      pantryName: item.pantryName,
      kind: "food" as const,
      id: item.foodId,
      name: names.get(item.foodId) ?? item.food.foodName,
      food: item.food,
      detail: item.food.brand?.brandName ?? null,
      checked: item.checked,
    })),
    ...ingredients.map((item) => ({
      pantryId: item.pantryId,
      pantryName: item.pantryName,
      kind: "ingredient" as const,
      id: item.ingredientId,
      name: item.ingredientName,
      food: null,
      detail: "for a recipe",
      checked: item.checked,
    })),
  ].sort(
    (a, b) =>
      a.pantryName.localeCompare(b.pantryName) ||
      a.pantryId.localeCompare(b.pantryId) ||
      a.name.localeCompare(b.name),
  );
  return (
    <>
      <PageHeader
        title="Grocery list"
        description="Foods you've used up or removed, and what recipes need. They come off the list when you add them to the pantry."
      />
      <GroceryList items={items} />
    </>
  );
}
