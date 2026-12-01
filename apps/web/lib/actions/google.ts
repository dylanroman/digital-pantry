"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { fail, type ActionResult } from "../action-result";
import { apiRequest } from "../api/client";
import { isApiError } from "../api/errors";
import type { AuthResponse, SignInMethods } from "../api/types";
import { clearPendingLink, getPendingLink } from "../auth/google";
import { ACCOUNT_PATH, LOGIN_PATH, safeNextPath } from "../auth/routes";
import { setSessionCookie } from "../auth/session";
import { callApi, runAction } from "./run";

export type LinkGoogleState =
  { status: "idle" } | { status: "error"; message: string };

/**
 * After Google sign-in found an existing account with the same email: the
 * user proves it's theirs with its password, which links Google and signs
 * them in.
 */
export async function linkGoogleWithPassword(
  _prev: LinkGoogleState,
  formData: FormData,
): Promise<LinkGoogleState> {
  const password = formData.get("password");
  if (typeof password !== "string" || !password) {
    return { status: "error", message: "Enter your password." };
  }
  const pending = await getPendingLink();
  if (!pending) redirect(`${LOGIN_PATH}?google=expired`);

  let auth: AuthResponse;
  try {
    ({ data: auth } = await apiRequest<AuthResponse>(
      "/auth/google/link-with-password",
      { method: "POST", body: { linkToken: pending.linkToken, password } },
    ));
  } catch (error) {
    if (isApiError(error) && error.code === "INVALID_LINK_TOKEN") {
      await clearPendingLink();
      redirect(`${LOGIN_PATH}?google=expired`);
    }
    if (isApiError(error) && error.status === 401) {
      return { status: "error", message: "That password isn't right." };
    }
    if (
      isApiError(error) &&
      error.status === 429 &&
      error.code !== "TOO_MANY_FAILED_LOGINS"
    ) {
      return {
        status: "error",
        message: "Too many attempts. Please wait a minute and try again.",
      };
    }
    return {
      status: "error",
      message: isApiError(error)
        ? error.message
        : "Something went wrong. Please try again.",
    };
  }

  await clearPendingLink();
  await setSessionCookie(auth.accessToken, auth.expiresIn);
  redirect(safeNextPath(pending.next));
}

/** Leaves the pending link (e.g. "use a different account"). */
export async function cancelGoogleLink(): Promise<void> {
  await clearPendingLink();
  redirect(LOGIN_PATH);
}

export async function disconnectGoogle(): Promise<ActionResult<SignInMethods>> {
  return runAction(async () => {
    const methods = await callApi<SignInMethods>("/auth/google", {
      method: "DELETE",
    });
    revalidatePath(ACCOUNT_PATH);
    return methods;
  });
}

/** Adds a password to an account created with Google. */
export async function setAccountPassword(
  password: string,
  confirmPassword: string,
): Promise<ActionResult<SignInMethods>> {
  if (!password) {
    return fail("Choose a password.", { password: "Choose a password." });
  }
  if (password !== confirmPassword) {
    return fail("Passwords don't match.", {
      confirmPassword: "Passwords don't match.",
    });
  }
  return runAction(async () => {
    const methods = await callApi<SignInMethods>("/auth/password", {
      method: "POST",
      body: { password },
    });
    revalidatePath(ACCOUNT_PATH);
    return methods;
  });
}
