"use server";

import { revalidatePath } from "next/cache";

import type { ActionResult } from "../action-result";
import { fail } from "../action-result";
import type { FoodDetail, PantryFood } from "../api/types";
import { isValidQuantity } from "../decimal";
import { callApi, runAction, seg } from "./run";

export interface FoodInput {
  foodName: string;
  brandId: string | null;
  categoryId: string | null;
  servingSize: string | null;
  servingSizeUnitId: string | null;
  nutrients: { nutrientId: string; amount: string }[];
}

function validate(input: FoodInput) {
  const fieldErrors: Record<string, string> = {};
  if (!input.foodName.trim()) fieldErrors.foodName = "Enter a name.";
  if ((input.servingSize === null) !== (input.servingSizeUnitId === null)) {
    fieldErrors.servingSize =
      "Give both a serving size and a unit, or neither.";
  }
  return Object.keys(fieldErrors).length > 0
    ? fail("Please fix the highlighted fields.", fieldErrors)
    : null;
}

const body = (input: FoodInput) => ({
  foodName: input.foodName.trim(),
  brandId: input.brandId,
  categoryId: input.categoryId,
  servingSize: input.servingSize,
  servingSizeUnitId: input.servingSizeUnitId,
  nutrients: input.nutrients,
});

export async function createFood(
  input: FoodInput,
): Promise<ActionResult<FoodDetail>> {
  const invalid = validate(input);
  if (invalid) return invalid;
  return runAction(async () => {
    const food = await callApi<FoodDetail>("/foods", {
      method: "POST",
      body: body(input),
    });
    revalidatePath("/foods");
    return food;
  });
}

export async function updateFood(
  foodId: string,
  input: FoodInput,
): Promise<ActionResult<FoodDetail>> {
  const invalid = validate(input);
  if (invalid) return invalid;
  return runAction(async () => {
    const food = await callApi<FoodDetail>(`/foods/${seg(foodId)}`, {
      method: "PATCH",
      body: body(input),
    });
    revalidatePath("/foods");
    return food;
  });
}

export async function deleteFood(foodId: string): Promise<ActionResult> {
  return runAction(async () => {
    await callApi(`/foods/${seg(foodId)}`, { method: "DELETE" });
    revalidatePath("/foods");
    return undefined;
  });
}

/** Creates a custom food and puts it straight into a pantry. */
export async function createFoodInPantry(
  pantryId: string,
  input: FoodInput,
  quantity: string,
  notes?: string,
): Promise<ActionResult<PantryFood>> {
  const invalid = validate(input);
  if (invalid) return invalid;
  if (!isValidQuantity(quantity)) {
    return fail("Enter a valid quantity.", {
      quantity: "Use a number ≥ 0 with up to 3 decimal places.",
    });
  }
  return runAction(async () => {
    const food = await callApi<FoodDetail>("/foods", {
      method: "POST",
      body: body(input),
    });
    const row = await callApi<PantryFood>(`/pantries/${seg(pantryId)}/foods`, {
      method: "POST",
      body: { foodId: food.foodId, quantity, ...(notes ? { notes } : {}) },
    });
    revalidatePath(`/pantries/${pantryId}`);
    revalidatePath("/pantries");
    revalidatePath("/foods");
    return row;
  });
}
