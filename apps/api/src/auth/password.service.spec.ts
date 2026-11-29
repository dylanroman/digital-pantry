import { PasswordService } from "./password.service.js";

describe("PasswordService (argon2id)", () => {
  const passwords = new PasswordService();

  it("hashes with argon2id and OWASP parameters, never storing the plain text", async () => {
    const hash = await passwords.hash("Correct-Horse-42");
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,p=1,t=2\$/);
    expect(hash).not.toContain("Correct-Horse-42");
  });

  it("uses a random salt (same password -> different hashes)", async () => {
    const [a, b] = await Promise.all([
      passwords.hash("Correct-Horse-42"),
      passwords.hash("Correct-Horse-42"),
    ]);
    expect(a).not.toBe(b);
  });

  it("verifies the correct password and rejects a wrong one", async () => {
    const hash = await passwords.hash("Correct-Horse-42");
    await expect(passwords.verify(hash, "Correct-Horse-42")).resolves.toBe(
      true,
    );
    await expect(passwords.verify(hash, "correct-horse-42")).resolves.toBe(
      false,
    );
  });

  it("returns false instead of throwing for malformed hashes", async () => {
    await expect(passwords.verify("not-a-hash", "x")).resolves.toBe(false);
  });

  it("flags hashes created with weaker parameters for rehashing", async () => {
    const argon2 = await import("argon2");
    const weak = await argon2.hash("x", {
      type: argon2.argon2id,
      memoryCost: 8192,
      timeCost: 1,
      parallelism: 1,
    });
    expect(passwords.needsRehash(weak)).toBe(true);
    expect(passwords.needsRehash(await passwords.hash("x"))).toBe(false);
  });

  it("dummy verification completes without throwing", async () => {
    await expect(
      passwords.verifyAgainstDummy("anything"),
    ).resolves.toBeUndefined();
  });
});
