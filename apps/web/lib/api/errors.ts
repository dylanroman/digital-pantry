import type { ApiErrorDetail } from "./types";

/** An error response from the API (or a failure to reach it). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: ApiErrorDetail[] = [],
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/** Parses the API's error envelope; falls back to a generic error. */
export function apiErrorFromBody(status: number, body: unknown): ApiError {
  const error =
    typeof body === "object" && body !== null && "error" in body
      ? (body as { error?: unknown }).error
      : undefined;
  if (typeof error === "object" && error !== null) {
    const { code, message, details } = error as {
      code?: unknown;
      message?: unknown;
      details?: unknown;
    };
    return new ApiError(
      status,
      typeof code === "string" ? code : "ERROR",
      typeof message === "string" ? message : "Request failed",
      Array.isArray(details) ? (details as ApiErrorDetail[]) : [],
    );
  }
  return new ApiError(status, "ERROR", `Request failed (HTTP ${status})`);
}
