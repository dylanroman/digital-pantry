import { createHmac } from "node:crypto";

import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  SetMetadata,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import type { Request, Response } from "express";

import type { EnvironmentVariables } from "../../config/env.validation.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { clientIp } from "./client-ip.js";

/** At most `limit` requests per client per `ttl` milliseconds. */
export interface RateLimitRule {
  limit: number;
  ttl: number;
}

export interface RateLimitOptions {
  /** For routes with RateLimitGuard but no @RateLimit(). */
  default: RateLimitRule;
  errorMessage?: string;
  /** WEB_API_SECRET: whose visitor IPs to believe (see clientIp). */
  webSecret?: string;
}

/** Provider token for RateLimitOptions (tests override it). */
export const RATE_LIMIT_OPTIONS = Symbol("RATE_LIMIT_OPTIONS");

const RULE_KEY = "rateLimitRule";
const DEFAULT_MESSAGE = "Too many requests, please try again later";
/** About one request in this many also deletes the expired windows. */
const SWEEP_EVERY = 200;

/** A different limit for this route than the default. */
export const RateLimit = (rule: RateLimitRule) => SetMetadata(RULE_KEY, rule);

export class RateLimitExceededException extends HttpException {
  /** `retryAfter` (seconds) is sent as the Retry-After header. */
  constructor(
    message = DEFAULT_MESSAGE,
    readonly retryAfter?: number,
    code = "TOO_MANY_REQUESTS",
  ) {
    super({ code, message }, HttpStatus.TOO_MANY_REQUESTS);
  }
}

/**
 * Request counts in fixed windows, in the database so every API instance
 * shares them. Keys are stored as keyed hashes: they hold IPs and emails.
 */
@Injectable()
export class RateLimitStore {
  private readonly logger = new Logger(RateLimitStore.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  /** Counts a request; returns the window's count and the seconds left. */
  async hit(
    key: string,
    ttl: number,
  ): Promise<{ count: number; secondsLeft: number }> {
    // One statement, so concurrent requests can't share a count.
    const [row] = await this.prisma.$queryRaw<
      { count: number; secondsLeft: number }[]
    >`
      INSERT INTO rate_limit_window AS w (window_key, request_count, resets_at)
      VALUES (${this.hash(key)}, 1, now() + ${ttl}::int * interval '1 millisecond')
      ON CONFLICT (window_key) DO UPDATE SET
        request_count = CASE WHEN w.resets_at <= now() THEN 1
                             ELSE w.request_count + 1 END,
        resets_at = CASE WHEN w.resets_at <= now() THEN excluded.resets_at
                         ELSE w.resets_at END
      RETURNING request_count AS "count",
        GREATEST(1, CEIL(EXTRACT(EPOCH FROM resets_at - now())))::int
          AS "secondsLeft"`;
    if (!row) throw new Error("rate_limit_window returned no row");
    if (Math.random() < 1 / SWEEP_EVERY) await this.sweep();
    return row;
  }

  async clear(key: string): Promise<void> {
    await this.prisma.rateLimitWindow.deleteMany({
      where: { windowKey: this.hash(key) },
    });
  }

  private async sweep(): Promise<void> {
    try {
      await this.prisma.rateLimitWindow.deleteMany({
        where: { resetsAt: { lt: new Date() } },
      });
    } catch (error) {
      this.logger.warn({ err: error }, "Couldn't delete expired rate limits");
    }
  }

  private hash(key: string): string {
    return createHmac("sha256", this.config.get("JWT_SECRET", { infer: true }))
      .update(`rate-limit|${key}`)
      .digest("base64url");
  }
}

/**
 * Limits a route per client IP (see clientIp). Sets X-RateLimit-Limit,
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

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const handler = context.getHandler();
    const controller = context.getClass();
    const rule =
      this.reflector.getAllAndOverride<RateLimitRule | undefined>(RULE_KEY, [
        handler,
        controller,
      ]) ?? this.options.default;

    const http = context.switchToHttp();
    const res = http.getResponse<Response>();
    const client = clientIp(http.getRequest<Request>(), this.options.webSecret);

    const { count, secondsLeft } = await this.store.hit(
      `${controller.name}.${handler.name}|${client}`,
      rule.ttl,
    );
    res.setHeader("X-RateLimit-Limit", rule.limit);
    res.setHeader("X-RateLimit-Remaining", Math.max(0, rule.limit - count));
    res.setHeader("X-RateLimit-Reset", secondsLeft);
    if (count > rule.limit) {
      throw new RateLimitExceededException(
        this.options.errorMessage,
        secondsLeft,
      );
    }
    return true;
  }
}
