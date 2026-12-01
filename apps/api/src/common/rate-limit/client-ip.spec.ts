import type { Request } from "express";

import { clientIp, ipBucket } from "./client-ip.js";

const SECRET = "s".repeat(40);

const request = (headers: Record<string, string>, ip = "203.0.113.9") =>
  ({ headers, ip, socket: {} }) as unknown as Request;

describe("clientIp", () => {
  const forwarded = { "x-client-ip": "198.51.100.7" };

  it("uses the visitor's IP from the web server", () => {
    const req = request({ ...forwarded, "x-web-api-secret": SECRET });
    expect(clientIp(req, SECRET)).toBe("198.51.100.7");
  });

  it.each([
    ["no secret", forwarded, SECRET],
    ["a wrong secret", { ...forwarded, "x-web-api-secret": "nope" }, SECRET],
    ["no configured secret", { ...forwarded, "x-web-api-secret": "" }, ""],
    [
      "an undefined configured secret",
      { ...forwarded, "x-web-api-secret": "undefined" },
      undefined,
    ],
    [
      "something that isn't an IP",
      { "x-client-ip": "evil", "x-web-api-secret": SECRET },
      SECRET,
    ],
  ])("uses the caller's own IP with %s", (_case, headers, secret) => {
    expect(clientIp(request(headers), secret)).toBe("203.0.113.9");
  });
});

describe("ipBucket", () => {
  it.each([
    ["198.51.100.7", "198.51.100.7"],
    ["::ffff:198.51.100.7", "198.51.100.7"],
    ["2001:db8:1:2:3:4:5:6", "2001:db8:1:2::/64"],
    ["2001:0DB8:0001:0002::9", "2001:db8:1:2::/64"],
    ["2001:db8::1", "2001:db8:0:0::/64"],
    ["fe80::1%en0", "fe80:0:0:0::/64"],
    ["::1", "0:0:0:0::/64"],
    ["64:ff9b::192.0.2.1", "64:ff9b:0:0::/64"],
    ["unknown", "unknown"],
  ])("%s -> %s", (address, bucket) => {
    expect(ipBucket(address)).toBe(bucket);
  });
});
