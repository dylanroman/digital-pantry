// A stand-in for Google's OAuth/OpenID Connect endpoints, used by the browser
// tests so they never contact Google. It signs real RS256 ID tokens with a
// test key and serves that key as a JWKS, so the API verifies them exactly
// as it verifies Google's.
//
// Usage: node e2e/mock-google-server.mjs <port> <client-id> <client-secret>
import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  sign,
} from "node:crypto";
import { createServer } from "node:http";
import { argv } from "node:process";
import { Buffer } from "node:buffer";

const PORT = Number(argv[2] ?? 4198);
const CLIENT_ID = argv[3] ?? "e2e-google-client";
const CLIENT_SECRET = argv[4] ?? "e2e-google-secret";
const KID = "e2e-key";

const { publicKey, privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const jwk = {
  ...publicKey.export({ format: "jwk" }),
  kid: KID,
  alg: "RS256",
  use: "sig",
};

/** code -> what the user picked on the consent page */
const codes = new Map();

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
function idToken(grant) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: "RS256", kid: KID, typ: "JWT" })}.${b64({
    iss: "https://accounts.google.com",
    aud: CLIENT_ID,
    sub: grant.sub,
    email: grant.email,
    email_verified: grant.verified,
    given_name: grant.givenName || undefined,
    family_name: grant.familyName || undefined,
    name:
      [grant.givenName, grant.familyName].filter(Boolean).join(" ") ||
      undefined,
    nonce: grant.nonce,
    iat: now,
    exp: now + 3600,
  })}`;
  return `${body}.${sign("RSA-SHA256", Buffer.from(body), privateKey).toString("base64url")}`;
}

const escape = (value) =>
  String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function readForm(req) {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  return new URLSearchParams(raw);
}

function send(res, status, body, type = "application/json") {
  res.writeHead(status, { "Content-Type": type });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);

  if (url.pathname === "/health") return send(res, 200, { ok: true });
  if (url.pathname === "/jwks") {
    res.setHeader("Cache-Control", "public, max-age=3600");
    return send(res, 200, { keys: [jwk] });
  }

  // Google's account chooser: a form the tests fill in.
  if (url.pathname === "/authorize" && req.method === "GET") {
    const p = url.searchParams;
    if (p.get("client_id") !== CLIENT_ID)
      return send(res, 400, "unknown client", "text/plain");
    const hidden = [
      "redirect_uri",
      "state",
      "nonce",
      "code_challenge",
      "code_challenge_method",
    ]
      .map(
        (name) =>
          `<input type="hidden" name="${name}" value="${escape(p.get(name) ?? "")}">`,
      )
      .join("");
    return send(
      res,
      200,
      `<!doctype html><title>Sign in - Google Accounts (test)</title>
      <h1>Choose an account</h1>
      <form method="post" action="/authorize">${hidden}
        <label>Email <input name="email" type="email"></label>
        <label>First name <input name="given_name"></label>
        <label>Last name <input name="family_name"></label>
        <label><input type="checkbox" name="verified" checked> Email verified</label>
        <button name="decision" value="allow">Continue</button>
        <button name="decision" value="deny">Cancel</button>
      </form>`,
      "text/html",
    );
  }
  if (url.pathname === "/authorize" && req.method === "POST") {
    const form = await readForm(req);
    const redirect = new URL(form.get("redirect_uri") ?? "");
    redirect.searchParams.set("state", form.get("state") ?? "");
    if (form.get("decision") !== "allow") {
      redirect.searchParams.set("error", "access_denied");
    } else {
      const code = randomBytes(16).toString("hex");
      const email = (form.get("email") ?? "").trim();
      codes.set(code, {
        email,
        // Stable per email, like Google's `sub`.
        sub: `google-${createHash("sha256").update(email.toLowerCase()).digest("hex").slice(0, 20)}`,
        givenName: form.get("given_name") ?? "",
        familyName: form.get("family_name") ?? "",
        verified: form.get("verified") === "on",
        nonce: form.get("nonce") ?? "",
        challenge: form.get("code_challenge") ?? "",
        redirectUri: form.get("redirect_uri") ?? "",
      });
      redirect.searchParams.set("code", code);
    }
    res.writeHead(302, { Location: redirect.toString() });
    return res.end();
  }

  if (url.pathname === "/token" && req.method === "POST") {
    const form = await readForm(req);
    const grant = codes.get(form.get("code") ?? "");
    codes.delete(form.get("code") ?? "");
    const challenge = createHash("sha256")
      .update(form.get("code_verifier") ?? "")
      .digest("base64url");
    if (
      !grant ||
      form.get("client_id") !== CLIENT_ID ||
      form.get("client_secret") !== CLIENT_SECRET ||
      form.get("redirect_uri") !== grant.redirectUri ||
      challenge !== grant.challenge
    ) {
      return send(res, 400, { error: "invalid_grant" });
    }
    return send(res, 200, {
      access_token: randomBytes(16).toString("hex"),
      id_token: idToken(grant),
      token_type: "Bearer",
      expires_in: 3599,
      scope: "openid email profile",
    });
  }

  return send(res, 404, { error: "not found" });
}).listen(PORT, () => console.log(`mock Google on :${PORT}`));
