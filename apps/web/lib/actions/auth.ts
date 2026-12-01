"use server";

import { redirect } from "next/navigation";

import type { ActionResult } from "../action-result";
import { apiRequest } from "../api/client";
import { isApiError } from "../api/errors";
import type { AuthResponse } from "../api/types";
import { LOGIN_PATH, safeNextPath } from "../auth/routes";
import {
  clearSessionCookie,
  getSessionToken,
  setSessionCookie,
  setWelcomeCookie,
} from "../auth/session";
import { callApi, runAction } from "./run";

export type AuthField =
  "email" | "password" | "confirmPassword" | "firstName" | "lastName";

export type AuthFormState =
  | { status: "idle" }
  | {
      status: "error";
      message: string;
      fieldErrors?: Partial<Record<AuthField, string>>;
      values: { email: string; firstName: string; lastName: string };
    };

const text = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

export async function login(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = text(formData, "email").trim();
  const password = text(formData, "password");
  const values = { email, firstName: "", lastName: "" };

  const fieldErrors: Partial<Record<AuthField, string>> = {};
  if (!email) fieldErrors.email = "Enter your email address.";
  if (!password) fieldErrors.password = "Enter your password.";
  if (Object.keys(fieldErrors).length > 0) {
    return {
      status: "error",
      message: "Please fill in both fields.",
      fieldErrors,
      values,
    };
  }

  let auth: AuthResponse;
  try {
    ({ data: auth } = await apiRequest<AuthResponse>("/auth/login", {
      method: "POST",
      body: { email, password },
    }));
  } catch (error) {
    return {
      status: "error",
      message: authErrorMessage(error),
      fieldErrors: apiFieldErrors(error),
      values,
    };
  }

  await setSessionCookie(auth.accessToken, auth.expiresIn);
  redirect(safeNextPath(formData.get("next")));
}

export async function signup(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const firstName = text(formData, "firstName").trim();
  const lastName = text(formData, "lastName").trim();
  const email = text(formData, "email").trim();
  const password = text(formData, "password");
  const confirmPassword = text(formData, "confirmPassword");
  const values = { email, firstName, lastName };

  const fieldErrors: Partial<Record<AuthField, string>> = {};
  if (!firstName) fieldErrors.firstName = "Enter your first name.";
  if (!lastName) fieldErrors.lastName = "Enter your last name.";
  if (!email) fieldErrors.email = "Enter your email address.";
  if (!password) fieldErrors.password = "Choose a password.";
  if (password && confirmPassword !== password) {
    fieldErrors.confirmPassword = "Passwords don't match.";
  }
  if (Object.keys(fieldErrors).length > 0) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors,
      values,
    };
  }

  let auth: AuthResponse;
  try {
    ({ data: auth } = await apiRequest<AuthResponse>("/auth/register", {
      method: "POST",
      body: { email, password, firstName, lastName },
    }));
  } catch (error) {
    const apiErrors = apiFieldErrors(error);
    if (isApiError(error) && error.status === 409) {
      return {
        status: "error",
        message: "An account with this email already exists.",
        fieldErrors: {
          email: "This email is already registered. Try logging in.",
        },
        values,
      };
    }
    return {
      status: "error",
      message: apiErrors
        ? "Please fix the highlighted fields."
        : authErrorMessage(error),
      fieldErrors: apiErrors,
      values,
    };
  }

  await setSessionCookie(auth.accessToken, auth.expiresIn);
  await setWelcomeCookie();
  redirect(safeNextPath(formData.get("next")));
}

export async function logout(): Promise<void> {
  const token = await getSessionToken();
  if (token) {
    try {
      // Ends the session, so the token stops working even if it was copied.
      await apiRequest("/auth/logout", { method: "POST", token });
    } catch {
      // Already ended, or the API is down: still forget the token here.
    }
  }
  await clearSessionCookie();
  redirect(LOGIN_PATH);
}

/** Ends every session of the user, on all devices. */
export async function logoutEverywhere(): Promise<ActionResult> {
  const result = await runAction(async () => {
    await callApi("/auth/logout-all", { method: "POST" });
    return undefined;
  });
  if (!result.ok) return result;
  await clearSessionCookie();
  redirect(LOGIN_PATH);
}

function authErrorMessage(error: unknown): string {
  if (!isApiError(error)) return "Something went wrong. Please try again.";
  if (error.status === 401) return "Invalid email or password.";
  if (error.status === 429 && error.code !== "TOO_MANY_FAILED_LOGINS")
    return "Too many attempts. Please wait a minute and try again.";
  if (error.code === "API_UNREACHABLE") return error.message;
  return error.message;
}

function apiFieldErrors(
  error: unknown,
): Partial<Record<AuthField, string>> | undefined {
  if (!isApiError(error) || error.details.length === 0) return undefined;
  const result: Partial<Record<AuthField, string>> = {};
  for (const detail of error.details) {
    const field = detail.field as AuthField;
    const message = detail.messages[0];
    if (
      message &&
      ["email", "password", "firstName", "lastName"].includes(field)
    ) {
      result[field] ??= message.charAt(0).toUpperCase() + message.slice(1);
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}
