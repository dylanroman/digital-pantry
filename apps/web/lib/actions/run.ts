import "server-only";

import { redirect } from "next/navigation";

import { failFromError, ok, type ActionResult } from "../action-result";
import { apiRequest, type ApiRequestOptions } from "../api/client";
import { isApiError } from "../api/errors";
import { LOGIN_PATH } from "../auth/routes";
import { clearSessionCookie, getSessionToken } from "../auth/session";

/** Authenticated API call from a Server Action. */
export async function callApi<T>(
  path: string,
  options: Omit<ApiRequestOptions, "token"> = {},
): Promise<T> {
  const token = await getSessionToken();
  const { data } = await apiRequest<T>(path, { ...options, token });
  return data;
}

/** Like callApi, but also returns pagination metadata. */
export async function callApiWithMeta<T>(
  path: string,
  options: Omit<ApiRequestOptions, "token"> = {},
) {
  const token = await getSessionToken();
  return apiRequest<T>(path, { ...options, token });
}

/**
 * Runs a Server Action body and converts failures into an ActionResult.
 * A missing or rejected session clears the cookie and redirects to login
 * (redirect() throws, so it happens outside the try block).
 */
export async function runAction<T>(
  body: () => Promise<T>,
  fallbackMessage?: string,
): Promise<ActionResult<T>> {
  let unauthenticated = false;
  try {
    if (!(await getSessionToken())) {
      unauthenticated = true;
    } else {
      return ok(await body());
    }
  } catch (error) {
    if (isApiError(error) && error.status === 401) {
      unauthenticated = true;
    } else {
      return failFromError(error, fallbackMessage);
    }
  }
  if (unauthenticated) {
    await clearSessionCookie();
    redirect(`${LOGIN_PATH}?expired=1`);
  }
  // Unreachable: redirect() throws.
  throw new Error("unreachable");
}

/** Path segment encoding so ids can never alter the API path. */
export const seg = (value: string) => encodeURIComponent(value);
