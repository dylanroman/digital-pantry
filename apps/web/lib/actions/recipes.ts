"use server";

import { revalidatePath } from "next/cache";

import type { ActionResult } from "../action-result";
import type { RecipeRating, RecipeReportReason } from "../api/types";
import { callApi, runAction, seg } from "./run";

const recipePath = (recipeId: string) => `/recipes/${seg(recipeId)}`;

function refresh(recipeId: string) {
  revalidatePath("/recipes");
  revalidatePath(`/recipes/${recipeId}`);
}

export async function rateRecipe(
  recipeId: string,
  stars: number,
): Promise<ActionResult<RecipeRating>> {
  return runAction(async () => {
    const rating = await callApi<RecipeRating>(
      `${recipePath(recipeId)}/rating`,
      { method: "POST", body: { stars } },
    );
    refresh(recipeId);
    return rating;
  });
}

export async function removeRecipeRating(
  recipeId: string,
): Promise<ActionResult<RecipeRating>> {
  return runAction(async () => {
    const rating = await callApi<RecipeRating>(
      `${recipePath(recipeId)}/rating`,
      { method: "DELETE" },
    );
    refresh(recipeId);
    return rating;
  });
}

export async function reportRecipe(
  recipeId: string,
  reason: RecipeReportReason,
): Promise<ActionResult> {
  return runAction(async () => {
    await callApi(`${recipePath(recipeId)}/reports`, {
      method: "POST",
      body: { reason },
    });
    // Not the recipe's own page: it may be hidden now.
    revalidatePath("/recipes");
    return undefined;
  });
}

/** Puts what the pantry is missing on its grocery list. */
export async function addMissingToGroceries(
  pantryId: string,
  recipeId: string,
): Promise<ActionResult<{ added: string[] }>> {
  return runAction(async () => {
    const result = await callApi<{ added: string[] }>(
      `/pantries/${seg(pantryId)}${recipePath(recipeId)}/groceries`,
      { method: "POST" },
    );
    revalidatePath("/grocery-list");
    return result;
  });
}
