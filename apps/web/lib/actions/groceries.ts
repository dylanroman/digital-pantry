"use server";

import { revalidatePath } from "next/cache";

import type { ActionResult } from "../action-result";
import type { GroceryItem } from "../api/types";
import { callApi, runAction, seg } from "./run";

const listPath = (pantryId: string) =>
  `/pantries/${seg(pantryId)}/grocery-items`;

const refresh = () => revalidatePath("/grocery-list");

export async function setGroceryItemChecked(
  pantryId: string,
  foodId: string,
  checked: boolean,
): Promise<ActionResult<GroceryItem>> {
  return runAction(async () => {
    const item = await callApi<GroceryItem>(
      `${listPath(pantryId)}/${seg(foodId)}`,
      { method: "PATCH", body: { checked } },
    );
    refresh();
    return item;
  });
}

export async function removeGroceryItem(
  pantryId: string,
  foodId: string,
): Promise<ActionResult> {
  return runAction(async () => {
    await callApi(`${listPath(pantryId)}/${seg(foodId)}`, {
      method: "DELETE",
    });
    refresh();
    return undefined;
  });
}

/** Empties one pantry's list. */
export async function removeAllGroceryItems(
  pantryId: string,
): Promise<ActionResult> {
  return runAction(async () => {
    await callApi(listPath(pantryId), { method: "DELETE" });
    refresh();
    return undefined;
  });
}
