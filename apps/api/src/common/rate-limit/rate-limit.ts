import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  SetMetadata,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request, Response } from "express";

/** At most `limit` requests per client per `ttl` milliseconds. */
export interface RateLimitRule {
  limit: number;
  ttl: number;
}

export interface RateLimitOptions {
  /** For routes with RateLimitGuard but no @RateLimit(). */
  default: RateLimitRule;
  errorMessage?: string;
}

/** Provider token for RateLimitOptions (tests override it). */
export const RATE_LIMIT_OPTIONS = Symbol("RATE_LIMIT_OPTIONS");

const RULE_KEY = "rateLimitRule";
const DEFAULT_MESSAGE = "Too many requests, please try again later";
/** Expired windows are swept once the store holds this many clients. */
const SWEEP_AT = 10_000;

/** A different limit for this route than the default. */
export const RateLimit = (rule: RateLimitRule) => SetMetadata(RULE_KEY, rule);

export class RateLimitExceededException extends HttpException {
  constructor(message = DEFAULT_MESSAGE) {
    super(message, HttpStatus.TOO_MANY_REQUESTS);
  }
}

/**
 * Request counts per client and route, in fixed windows. In memory, so
 * each API instance (each serverless instance on Vercel) counts separately.
 */
@Injectable()
export class RateLimitStore {
  private readonly windows = new Map<
    string,
    { count: number; resetAt: number }
  >();

  /** Counts a request; returns the window's count and when it resets. */
  hit(key: string, ttl: number, now = Date.now()) {
    if (this.windows.size >= SWEEP_AT) this.sweep(now);
    let window = this.windows.get(key);
    if (!window || window.resetAt <= now) {
      window = { count: 0, resetAt: now + ttl };
      this.windows.set(key, window);
    }
    window.count++;
    return { count: window.count, resetAt: window.resetAt };
  }

  private sweep(now: number): void {
    for (const [key, window] of this.windows) {
      if (window.resetAt <= now) this.windows.delete(key);
    }
  }
}

/**
 * Limits a route per client IP (see TRUST_PROXY). Sets X-RateLimit-Limit,
 * -Remaining and -Reset, and Retry-After when the limit is reached.
 * Replaces @nestjs/throttler, which is CommonJS and require()s NestJS 12's
 * ES modules, something Vercel's function loader refuses.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly store: RateLimitStore,
    @Inject(RATE_LIMIT_OPTIONS) private readonly options: RateLimitOptions,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const handler = context.getHandler();
    const controller = context.getClass();
    const rule =
      this.reflector.getAllAndOverride<RateLimitRule | undefined>(RULE_KEY, [
        handler,
        controller,
      ]) ?? this.options.default;

    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    const client = req.ip ?? req.socket.remoteAddress ?? "unknown";
    const key = `${controller.name}.${handler.name}|${client}`;

    const now = Date.now();
    const { count, resetAt } = this.store.hit(key, rule.ttl, now);
    const secondsLeft = Math.max(1, Math.ceil((resetAt - now) / 1000));
    res.setHeader("X-RateLimit-Limit", rule.limit);
    res.setHeader("X-RateLimit-Remaining", Math.max(0, rule.limit - count));
    res.setHeader("X-RateLimit-Reset", secondsLeft);
    if (count > rule.limit) {
      res.setHeader("Retry-After", secondsLeft);
      throw new RateLimitExceededException(this.options.errorMessage);
    }
    return true;
  }
}
