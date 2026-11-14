import { isApiError } from "./api/errors";

export type FieldErrors = Record<string, string>;

export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: string; fieldErrors?: FieldErrors };

export function ok<T>(data: T): ActionResult<T>;
export function ok(): ActionResult<undefined>;
export function ok<T>(data?: T): ActionResult<T | undefined> {
  return { ok: true, data };
}

export function fail(
  error: string,
  fieldErrors?: FieldErrors,
  code?: string,
): { ok: false; error: string; code?: string; fieldErrors?: FieldErrors } {
  return {
    ok: false,
    error,
    ...(code ? { code } : {}),
    ...(fieldErrors ? { fieldErrors } : {}),
  };
}

/**
 * Turns an API error into a form result: validation details become
 * per-field messages (first message per field, keyed by the API field name).
 */
export function failFromError(
  error: unknown,
  fallback = "Something went wrong. Please try again.",
): { ok: false; error: string; code?: string; fieldErrors?: FieldErrors } {
  if (!isApiError(error)) return fail(fallback);
  const fieldErrors: FieldErrors = {};
  for (const detail of error.details) {
    const message = detail.messages[0];
    if (message && !(detail.field in fieldErrors)) {
      fieldErrors[detail.field] = sentenceCase(message);
    }
  }
  const message =
    error.code === "VALIDATION_ERROR" && Object.keys(fieldErrors).length > 0
      ? "Please fix the highlighted fields."
      : error.message;
  return fail(
    message,
    Object.keys(fieldErrors).length > 0 ? fieldErrors : undefined,
    error.code,
  );
}

function sentenceCase(message: string): string {
  return message.charAt(0).toUpperCase() + message.slice(1);
}
