import { Global, Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import type { EnvironmentVariables } from "../../config/env.validation.js";
import {
  RATE_LIMIT_OPTIONS,
  RateLimitGuard,
  type RateLimitOptions,
  RateLimitStore,
} from "./rate-limit.js";

/**
 * Rate limits for routes with @UseGuards(RateLimitGuard): register/login by
 * default (AUTH_RATE_LIMIT_*), others with their own @RateLimit().
 */
@Global()
@Module({
  providers: [
    {
      provide: RATE_LIMIT_OPTIONS,
      inject: [ConfigService],
      useFactory: (
        config: ConfigService<EnvironmentVariables, true>,
      ): RateLimitOptions => ({
        default: {
          ttl:
            config.get("AUTH_RATE_LIMIT_TTL_SECONDS", { infer: true }) * 1000,
          limit: config.get("AUTH_RATE_LIMIT_MAX", { infer: true }),
        },
        webSecret: config.get("WEB_API_SECRET", { infer: true }),
        errorMessage: "Too many attempts, please try again later",
      }),
    },
    RateLimitStore,
    RateLimitGuard,
  ],
  exports: [RATE_LIMIT_OPTIONS, RateLimitStore, RateLimitGuard],
})
export class RateLimitModule {}
