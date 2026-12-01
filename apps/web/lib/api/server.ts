import "server-only";

import { notFound, redirect } from "next/navigation";
import { cache } from "react";

import { LOGIN_PATH } from "../auth/routes";
import { getSessionToken } from "../auth/session";
import { apiRequest, type ApiRequestOptions, type ApiResult } from "./client";
import { isApiError } from "./errors";
import type { Page, UserProfile } from "./types";

/** Where Server Components send users whose token the API rejected. */
export const SESSION_EXPIRED_PATH = "/auth/expired";

/**
 * Authenticated GET for Server Components. Redirects to the login page when
 * there's no session or the API rejects the token, and renders the 404 page
 * for 404s (the API returns 404 for resources the user can't access).
 */
export async function serverGet<T>(
  path: string,
  query?: ApiRequestOptions["query"],
): Promise<ApiResult<T>> {
  const token = await getSessionToken();
  if (!token) redirect(LOGIN_PATH);
  try {
    return await apiRequest<T>(path, { token, query });
  } catch (error) {
    if (isApiError(error) && error.status === 401)
      redirect(SESSION_EXPIRED_PATH);
    if (isApiError(error) && error.status === 404) notFound();
    throw error;
  }
}

/**
 * For extras a page can do without: null when they can't be loaded, e.g. when
 * the API is older than the site. Only an expired session still redirects.
 */
export async function serverTryGet<T>(
  path: string,
  query?: ApiRequestOptions["query"],
): Promise<T | null> {
  const token = await getSessionToken();
  if (!token) redirect(LOGIN_PATH);
  try {
    return (await apiRequest<T>(path, { token, query })).data;
  } catch (error) {
    if (!isApiError(error)) throw error;
    if (error.status === 401) redirect(SESSION_EXPIRED_PATH);
    return null;
  }
}

/** One page of a paginated list. */
export async function serverGetPage<T>(
  path: string,
  query?: ApiRequestOptions["query"],
): Promise<Page<T>> {
  const { data, meta } = await serverGet<T[]>(path, query);
  return {
    items: data,
    meta: meta ?? {
      page: 1,
      pageSize: data.length,
      totalItems: data.length,
      totalPages: 1,
    },
  };
}

/** Every item of a paginated list (pages of 100; capped for safety). */
export async function serverGetAll<T>(
  path: string,
  query: ApiRequestOptions["query"] = {},
  maxPages = 20,
): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const result = await serverGetPage<T>(path, {
      ...query,
      page,
      pageSize: 100,
    });
    items.push(...result.items);
    if (page >= result.meta.totalPages) break;
  }
  return items;
}

/** The signed-in user, fetched once per request. */
export const getCurrentUser = cache(async () => {
  const { data } = await serverGet<UserProfile>("/auth/me");
  return data;
});
