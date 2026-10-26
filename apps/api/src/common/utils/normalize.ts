/** Canonical form for email addresses: trimmed, Unicode-normalized, lowercase. */
export function normalizeEmail(email: string): string {
  return email.normalize("NFKC").trim().toLowerCase();
}

/** class-transformer helper: trims strings, leaves other values untouched. */
export const trimString = ({ value }: { value: unknown }): unknown =>
  typeof value === "string" ? value.trim() : value;

/** class-transformer helper for boolean query strings ("true"/"false"). */
export const toBoolean = ({ value }: { value: unknown }): unknown => {
  if (value === "true") return true;
  if (value === "false") return false;
  return value;
};
