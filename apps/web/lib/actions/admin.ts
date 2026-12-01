"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { isRedirect } from "@/lib/is-redirect";

import { type ActionResult, failFromError, ok } from "../action-result";
import { adminApi } from "../admin/api";
import {
  clearAdminCookie,
  getAdminToken,
  setAdminCookie,
} from "../admin/session";
import { apiRequest } from "../api/client";
import { isApiError } from "../api/errors";
import type { AdminLoginResponse } from "../api/types";
import { ADMIN_LOGIN_PATH, ADMIN_PATH } from "../auth/routes";
import { seg } from "./run";

export type AdminLoginState = { error?: string; email: string };

export async function adminLogin(
  _prev: AdminLoginState,
  formData: FormData,
): Promise<AdminLoginState> {
  const text = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  const email = text("email").trim();
  const password = text("password");
  if (!email || !password) {
    return { error: "Enter your email and password.", email };
  }
  let login: AdminLoginResponse;
  try {
    ({ data: login } = await apiRequest<AdminLoginResponse>("/admin/login", {
      method: "POST",
      body: { email, password },
    }));
  } catch (error) {
    if (!isApiError(error)) {
      return { error: "Something went wrong. Please try again.", email };
    }
    return {
      error:
        error.status === 401 || error.code === "VALIDATION_ERROR"
          ? "Invalid email or password."
          : error.message,
      email,
    };
  }
  await setAdminCookie(login.accessToken, login.expiresIn);
  redirect(ADMIN_PATH);
}

export async function adminLogout(): Promise<void> {
  const token = await getAdminToken();
  if (token) {
    try {
      await apiRequest("/admin/logout", { method: "POST", token });
    } catch {
      // Already ended, or the API is down: still forget the token here.
    }
  }
  await clearAdminCookie();
  redirect(ADMIN_LOGIN_PATH);
}

async function change(
  path: string,
  method: "POST" | "DELETE",
): Promise<ActionResult> {
  try {
    await adminApi(path, { method });
  } catch (error) {
    if (isRedirect(error)) throw error;
    return failFromError(error);
  }
  revalidatePath(ADMIN_PATH);
  return ok();
}

/** Ends a user's logins on every device. */
export async function adminLogoutUser(userId: string): Promise<ActionResult> {
  return change(`/admin/users/${seg(userId)}/logout`, "POST");
}

export async function adminDeleteUser(userId: string): Promise<ActionResult> {
  return change(`/admin/users/${seg(userId)}`, "DELETE");
}
