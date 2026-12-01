import { createHash, timingSafeEqual } from "node:crypto";
import { isIP, isIPv4 } from "node:net";

import type { Request } from "express";

/** The visitor's IP, sent by the web server with its secret. */
export const CLIENT_IP_HEADER = "x-client-ip";
/** Proves a request comes from the web server (WEB_API_SECRET). */
export const WEB_SECRET_HEADER = "x-web-api-secret";

const digest = (value: string) => createHash("sha256").update(value).digest();

/**
 * Who a request counts against. The web server calls the API for its
 * visitors, so it sends their IP; that's believed only with its secret, or
 * anyone could pick a new IP for every attempt. Otherwise it's the caller's
 * own IP (see TRUST_PROXY).
 */
export function clientIp(req: Request, webSecret: string | undefined): string {
  const secret = req.headers[WEB_SECRET_HEADER];
  const forwarded = req.headers[CLIENT_IP_HEADER];
  if (
    webSecret &&
    typeof secret === "string" &&
    typeof forwarded === "string" &&
    isIP(forwarded) &&
    // Hashed first: timingSafeEqual needs equal lengths.
    timingSafeEqual(digest(secret), digest(webSecret))
  ) {
    return ipBucket(forwarded);
  }
  return ipBucket(req.ip ?? req.socket.remoteAddress ?? "unknown");
}

/**
 * IPv6 addresses count by their /64, the block one connection usually gets:
 * otherwise a client could use a fresh address for every attempt.
 */
export function ipBucket(address: string): string {
  const ip = address.split("%")[0] ?? "";
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  if (mapped && isIPv4(mapped)) return mapped;
  if (isIP(ip) !== 6) return ip;
  const [head = "", tail] = ip.split("::");
  // A dotted IPv4 ending is two groups.
  const groups = (part: string) =>
    part
      ? part.split(":").flatMap((g) => (g.includes(".") ? ["0", "0"] : [g]))
      : [];
  const start = groups(head);
  const end = tail === undefined ? [] : groups(tail);
  const zeros = Array<string>(Math.max(0, 8 - start.length - end.length));
  return `${[...start, ...zeros.fill("0"), ...end]
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(":")}::/64`;
}
