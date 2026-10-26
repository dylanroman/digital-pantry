import { Injectable } from "@nestjs/common";
import * as argon2 from "argon2";

/**
 * argon2id parameters (OWASP Password Storage Cheat Sheet minimum:
 * m=19 MiB, t=2, p=1). Encoded into every hash, so they can be raised later;
 * older hashes are transparently upgraded on the next successful login.
 */
export const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

@Injectable()
export class PasswordService {
  private dummyHash?: Promise<string>;

  hash(password: string): Promise<string> {
    return argon2.hash(password, ARGON2_OPTIONS);
  }

  /** Returns false (never throws) for wrong passwords or malformed hashes. */
  async verify(passwordHash: string, password: string): Promise<boolean> {
    try {
      return await argon2.verify(passwordHash, password);
    } catch {
      return false;
    }
  }

  needsRehash(passwordHash: string): boolean {
    try {
      return argon2.needsRehash(passwordHash, ARGON2_OPTIONS);
    } catch {
      return false;
    }
  }

  /**
   * Burns the same CPU/memory as a real verification. Used when the email is
   * unknown so response timing does not reveal which accounts exist.
   */
  async verifyAgainstDummy(password: string): Promise<void> {
    this.dummyHash ??= this.hash("dummy-password-for-timing-equalization");
    await this.verify(await this.dummyHash, password);
  }
}
