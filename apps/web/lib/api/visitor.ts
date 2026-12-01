import "server-only";

import { headers } from "next/headers";

/**
 * Tells the API which visitor a request is for, so its rate limits count
 * people, not this server. The API believes it because of WEB_API_SECRET (the
 * same value there); without one, nothing is sent.
 */
export async function visitorHeaders(): Promise<Record<string, string>> {
  const secret = process.env.WEB_API_SECRET?.trim();
  if (!secret) return {};
  const ip = visitorIp(await headers(), Boolean(process.env.VERCEL));
  return ip ? { "X-Client-IP": ip, "X-Web-Api-Secret": secret } : {};
}

/**
 * Vercel sets its own header, which visitors can't. Elsewhere it's the last
 * X-Forwarded-For entry, the one added by the nearest proxy (or Next.js):
 * visitors can make up the earlier ones.
 */
export function visitorIp(
  headers: Pick<Headers, "get">,
  onVercel: boolean,
): string | undefined {
  const value =
    (onVercel ? headers.get("x-vercel-forwarded-for") : null) ??
    headers.get("x-forwarded-for");
  return value?.split(",").at(-1)?.trim() || undefined;
}
