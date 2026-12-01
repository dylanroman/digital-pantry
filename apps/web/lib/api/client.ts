import "server-only";

import { apiErrorFromBody, ApiError } from "./errors";
import type { PaginationMeta } from "./types";
import { visitorHeaders } from "./visitor";

const DEFAULT_API_URL = "http://localhost:4000";

export function apiBaseUrl(): string {
  return (process.env.API_URL ?? DEFAULT_API_URL).replace(/\/+$/, "");
}

type Query = Record<string, string | number | boolean | undefined | null>;

export interface ApiRequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  query?: Query;
  token?: string;
}

export interface ApiResult<T> {
  data: T;
  meta?: PaginationMeta;
}

export function buildUrl(path: string, query?: Query): string {
  const url = new URL(path.replace(/^\/?/, "/"), `${apiBaseUrl()}/`);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
}

/**
 * Calls the Digital Pantry API from the Next.js server. Unwraps the
 * `{ success, data, meta }` envelope and throws `ApiError` for error
 * envelopes, network failures, and unexpected responses.
 */
export async function apiRequest<T>(
  path: string,
  { method = "GET", body, query, token }: ApiRequestOptions = {},
): Promise<ApiResult<T>> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(await visitorHeaders()),
  };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(buildUrl(path, query), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    throw new ApiError(
      503,
      "API_UNREACHABLE",
      "Can't reach the Digital Pantry API. Is it running?",
    );
  }

  if (response.status === 204) {
    return { data: undefined as T };
  }

  let json: unknown = null;
  try {
    json = await response.json();
  } catch {
    // Non-JSON body: handled below.
  }

  if (!response.ok) throw apiErrorFromBody(response.status, json);

  const envelope = json as {
    success?: unknown;
    data?: T;
    meta?: PaginationMeta;
  };
  if (envelope?.success !== true) {
    throw new ApiError(502, "BAD_RESPONSE", "Unexpected response from the API");
  }
  return { data: envelope.data as T, meta: envelope.meta };
}
