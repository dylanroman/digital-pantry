"use server";

import { revalidatePath } from "next/cache";

import type { ActionResult } from "../action-result";
import type { GroceryKind } from "../api/types";
import { callApi, runAction, seg } from "./run";

const PATHS: Record<GroceryKind, string> = {
  food: "grocery-items",
  ingredient: "grocery-ingredients",
};

const itemPath = (pantryId: string, kind: GroceryKind, id: string) =>
  `/pantries/${seg(pantryId)}/${kind === "food" ? PATHS.food : PATHS.ingredient}/${seg(id)}`;

const refresh = () => revalidatePath("/grocery-list");

export async function setGroceryItemChecked(
  pantryId: string,
  kind: GroceryKind,
  id: string,
  checked: boolean,
): Promise<ActionResult> {
  return runAction(async () => {
    await callApi(itemPath(pantryId, kind, id), {
      method: "PATCH",
      body: { checked },
    });
    refresh();
    return undefined;
  });
}

export async function removeGroceryItem(
  pantryId: string,
  kind: GroceryKind,
  id: string,
): Promise<ActionResult> {
  return runAction(async () => {
    await callApi(itemPath(pantryId, kind, id), { method: "DELETE" });
    refresh();
    return undefined;
  });
}

/** Empties one pantry's list. */
export async function removeAllGroceryItems(
  pantryId: string,
): Promise<ActionResult> {
  return runAction(async () => {
    await callApi(`/pantries/${seg(pantryId)}/${PATHS.food}`, {
      method: "DELETE",
    });
    refresh();
    return undefined;
  });
}
