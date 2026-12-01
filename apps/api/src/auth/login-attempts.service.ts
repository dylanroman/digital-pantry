import { Injectable } from "@nestjs/common";

import {
  RateLimitExceededException,
  RateLimitStore,
} from "../common/rate-limit/rate-limit.js";

/** Wrong passwords allowed for one email before a wait. */
export const MAX_FAILED_LOGINS = 20;
export const FAILED_LOGIN_WINDOW_MS = 15 * 60_000;

/**
 * Limits password guesses for one email, whatever IPs they come from. Emails
 * without an account are limited the same way, so it doesn't reveal which
 * exist. Google sign-in isn't affected, and the wait isn't extended by
 * further attempts.
 */
@Injectable()
export class LoginAttemptsService {
  constructor(private readonly store: RateLimitStore) {}

  /** Call before checking a password; counted first, so parallel guesses are too. */
  async begin(email: string): Promise<void> {
    const { count, secondsLeft } = await this.store.hit(
      key(email),
      FAILED_LOGIN_WINDOW_MS,
    );
    if (count > MAX_FAILED_LOGINS) {
      const minutes = Math.ceil(secondsLeft / 60);
      throw new RateLimitExceededException(
        `Too many failed logins for this email. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`,
        secondsLeft,
        "TOO_MANY_FAILED_LOGINS",
      );
    }
  }

  /** Call when the password was right. */
  async succeeded(email: string): Promise<void> {
    await this.store.clear(key(email));
  }
}

const key = (email: string) => `failed-login|${email}`;
