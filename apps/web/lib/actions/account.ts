"use server";

import { revalidatePath } from "next/cache";

import type { ActionResult } from "../action-result";
import { fail } from "../action-result";
import type { UserProfile } from "../api/types";
import { callApi, runAction } from "./run";

export async function updateProfile(
  firstName: string,
  lastName: string,
): Promise<ActionResult<UserProfile>> {
  const fieldErrors: Record<string, string> = {};
  if (!firstName.trim()) fieldErrors.firstName = "Enter your first name.";
  if (!lastName.trim()) fieldErrors.lastName = "Enter your last name.";
  if (Object.keys(fieldErrors).length > 0) {
    return fail("Please fix the highlighted fields.", fieldErrors);
  }
  return runAction(async () => {
    const user = await callApi<UserProfile>("/users/me", {
      method: "PATCH",
      body: { firstName: firstName.trim(), lastName: lastName.trim() },
    });
    revalidatePath("/", "layout");
    return user;
  });
}
