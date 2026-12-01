"use server";

import { adminChange } from "./admin-change";
import { seg } from "./run";

/** Publishes it, and clears its reports. */
export async function adminApproveRecipe(recipeId: string) {
  return adminChange(`/admin/recipes/${seg(recipeId)}/approve`, "POST");
}

export async function adminRemoveRecipe(recipeId: string) {
  return adminChange(`/admin/recipes/${seg(recipeId)}/remove`, "POST");
}
