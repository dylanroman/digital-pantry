import "server-only";

import { revalidatePath } from "next/cache";

import { type ActionResult, failFromError, ok } from "../action-result";
import { adminApi } from "../admin/api";
import { ADMIN_PATH } from "../auth/routes";
import { isRedirect } from "../is-redirect";

/** A change made by the signed-in admin; refreshes the admin pages. */
export async function adminChange(
  path: string,
  method: "POST" | "DELETE",
): Promise<ActionResult> {
  try {
    await adminApi(path, { method });
  } catch (error) {
    if (isRedirect(error)) throw error;
    return failFromError(error);
  }
  revalidatePath(ADMIN_PATH, "layout");
  return ok();
}
