import "server-only";

import { redirect } from "next/navigation";

import {
  apiRequest,
  type ApiRequestOptions,
  type ApiResult,
} from "../api/client";
import { isApiError } from "../api/errors";
import { ADMIN_LOGIN_PATH } from "../auth/routes";
import { getAdminToken } from "./session";

/** API call as the admin; without a working login it goes to the login page. */
export async function adminApi<T>(
  path: string,
  options: Omit<ApiRequestOptions, "token"> = {},
): Promise<ApiResult<T>> {
  const token = await getAdminToken();
  if (!token) redirect(ADMIN_LOGIN_PATH);
  try {
    return await apiRequest<T>(path, { ...options, token });
  } catch (error) {
    if (isApiError(error) && error.status === 401) {
      redirect(`${ADMIN_LOGIN_PATH}?expired=1`);
    }
    throw error;
  }
}
