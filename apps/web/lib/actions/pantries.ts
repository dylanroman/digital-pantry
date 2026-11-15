"use server";

import { revalidatePath } from "next/cache";

import type { ActionResult } from "../action-result";
import { fail } from "../action-result";
import type {
  ConsumeResult,
  FoodDetail,
  FoodSummary,
  InviteStatus,
  Pantry,
  PantryFood,
  PantryInvite,
  PaginationMeta,
  UsdaSearchResult,
} from "../api/types";
import { isValidQuantity } from "../decimal";
import { MAX_NOTE_LENGTH } from "../limits";
import { callApi, callApiWithMeta, runAction, seg } from "./run";

const pantryPath = (pantryId: string) => `/pantries/${seg(pantryId)}`;

function refreshPantry(pantryId: string) {
  revalidatePath(`/pantries/${pantryId}`);
  revalidatePath("/pantries");
}

// ---------------------------------------------------------------- pantries

export async function createPantry(
  pantryName: string,
): Promise<ActionResult<Pantry>> {
  const name = pantryName.trim();
  if (!name)
    return fail("Give your pantry a name.", { pantryName: "Enter a name." });
  return runAction(async () => {
    const pantry = await callApi<Pantry>("/pantries", {
      method: "POST",
      body: { pantryName: name },
    });
    revalidatePath("/pantries");
    return pantry;
  });
}

export async function renamePantry(
  pantryId: string,
  pantryName: string,
): Promise<ActionResult<Pantry>> {
  const name = pantryName.trim();
  if (!name)
    return fail("Give your pantry a name.", { pantryName: "Enter a name." });
  return runAction(async () => {
    const pantry = await callApi<Pantry>(pantryPath(pantryId), {
      method: "PATCH",
      body: { pantryName: name },
    });
    refreshPantry(pantryId);
    return pantry;
  });
}

export async function deletePantry(pantryId: string): Promise<ActionResult> {
  return runAction(async () => {
    await callApi(pantryPath(pantryId), { method: "DELETE" });
    revalidatePath("/pantries");
    return undefined;
  });
}

// ----------------------------------------------------------------- members

/** Owner removes a member, or a member removes themselves (leaves). */
export async function removeMember(
  pantryId: string,
  userId: string,
): Promise<ActionResult> {
  return runAction(async () => {
    await callApi(`${pantryPath(pantryId)}/members/${seg(userId)}`, {
      method: "DELETE",
    });
    refreshPantry(pantryId);
    return undefined;
  });
}

// ----------------------------------------------------------------- invites

export async function inviteMember(
  pantryId: string,
  email: string,
): Promise<ActionResult<PantryInvite>> {
  const trimmed = email.trim();
  if (!trimmed)
    return fail("Enter an email address.", {
      email: "Enter an email address.",
    });
  return runAction(async () => {
    const invite = await callApi<PantryInvite>(
      `${pantryPath(pantryId)}/invites`,
      {
        method: "POST",
        body: { email: trimmed },
      },
    );
    refreshPantry(pantryId);
    return invite;
  });
}

export async function revokeInvite(
  pantryId: string,
  userId: string,
): Promise<ActionResult> {
  return runAction(async () => {
    await callApi(`${pantryPath(pantryId)}/invites/${seg(userId)}`, {
      method: "DELETE",
    });
    refreshPantry(pantryId);
    return undefined;
  });
}

export async function respondToInvite(
  pantryId: string,
  userId: string,
  status: Extract<InviteStatus, "ACCEPTED" | "DECLINED">,
): Promise<ActionResult<PantryInvite>> {
  return runAction(async () => {
    const invite = await callApi<PantryInvite>(
      `/invites/${seg(pantryId)}/${seg(userId)}`,
      {
        method: "PATCH",
        body: { status },
      },
    );
    revalidatePath("/pantries");
    return invite;
  });
}

// ------------------------------------------------------------ pantry foods

export type AddFoodInput = ({ foodId: string } | { fdcId: number }) & {
  quantity: string;
  /** Optional note; blank means none. */
  notes?: string;
};

export async function addPantryFood(
  pantryId: string,
  input: AddFoodInput,
): Promise<ActionResult<PantryFood>> {
  if (input.notes && input.notes.trim().length > MAX_NOTE_LENGTH) {
    return fail("That note is too long.", {
      notes: `Keep notes to ${MAX_NOTE_LENGTH} characters.`,
    });
  }
  if (!isValidQuantity(input.quantity)) {
    return fail("Enter a valid quantity.", {
      quantity: "Use a number ≥ 0 with up to 3 decimal places.",
    });
  }
  return runAction(async () => {
    const row = await callApi<PantryFood>(`${pantryPath(pantryId)}/foods`, {
      method: "POST",
      body: input,
    });
    refreshPantry(pantryId);
    return row;
  });
}

/** Updates the quantity and/or note (null or blank clears the note). */
export async function updatePantryFood(
  pantryId: string,
  foodId: string,
  changes: { quantity?: string; notes?: string | null },
): Promise<ActionResult<PantryFood>> {
  if (changes.quantity !== undefined && !isValidQuantity(changes.quantity)) {
    return fail("Enter a valid quantity.", {
      quantity: "Use a number ≥ 0 with up to 3 decimal places.",
    });
  }
  if (
    typeof changes.notes === "string" &&
    changes.notes.trim().length > MAX_NOTE_LENGTH
  ) {
    return fail("That note is too long.", {
      notes: `Keep notes to ${MAX_NOTE_LENGTH} characters.`,
    });
  }
  return runAction(async () => {
    const row = await callApi<PantryFood>(
      `${pantryPath(pantryId)}/foods/${seg(foodId)}`,
      { method: "PATCH", body: changes },
    );
    refreshPantry(pantryId);
    return row;
  });
}

/** Sets the absolute quantity (used by the + button). */
export async function setPantryFoodQuantity(
  pantryId: string,
  foodId: string,
  quantity: string,
): Promise<ActionResult<PantryFood>> {
  return updatePantryFood(pantryId, foodId, { quantity });
}

export async function consumePantryFood(
  pantryId: string,
  foodId: string,
  amount: string,
): Promise<ActionResult<ConsumeResult>> {
  return runAction(async () => {
    const result = await callApi<ConsumeResult>(
      `${pantryPath(pantryId)}/foods/${seg(foodId)}/consume`,
      { method: "POST", body: { amount } },
    );
    refreshPantry(pantryId);
    return result;
  });
}

export async function removePantryFood(
  pantryId: string,
  foodId: string,
): Promise<ActionResult> {
  return runAction(async () => {
    await callApi(`${pantryPath(pantryId)}/foods/${seg(foodId)}`, {
      method: "DELETE",
    });
    refreshPantry(pantryId);
    return undefined;
  });
}

// -------------------------------------------------------- catalog lookups

export async function searchFoods(
  search: string,
): Promise<ActionResult<FoodSummary[]>> {
  return runAction(() =>
    callApi<FoodSummary[]>("/foods", {
      query: {
        search: search.trim() || undefined,
        pageSize: 12,
        sortBy: "foodName",
      },
    }),
  );
}

export async function getFoodDetail(
  foodId: string,
): Promise<ActionResult<FoodDetail>> {
  return runAction(() => callApi<FoodDetail>(`/foods/${seg(foodId)}`));
}

/** Searches USDA FoodData Central branded foods through the API. */
export async function searchUsda(
  query: string,
  page = 1,
): Promise<ActionResult<{ items: UsdaSearchResult[]; meta: PaginationMeta }>> {
  const trimmed = query.trim();
  if (trimmed.length < 2) {
    return fail("Type at least 2 characters to search.", {
      query: "Type at least 2 characters.",
    });
  }
  return runAction(async () => {
    const { data, meta } = await callApiWithMeta<UsdaSearchResult[]>(
      "/usda/foods",
      {
        query: { query: trimmed, page, pageSize: 10 },
      },
    );
    return {
      items: data,
      meta: meta ?? {
        page,
        pageSize: 10,
        totalItems: data.length,
        totalPages: 1,
      },
    };
  });
}
