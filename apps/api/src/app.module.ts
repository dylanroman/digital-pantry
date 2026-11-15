import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { APP_FILTER, APP_INTERCEPTOR, APP_PIPE } from "@nestjs/core";
import { ThrottlerModule } from "@nestjs/throttler";
import { LoggerModule } from "nestjs-pino";

import { AuthModule } from "./auth/auth.module";
import { CatalogModule } from "./catalog/catalog.module";
import { AllExceptionsFilter } from "./common/filters/all-exceptions.filter";
import { ResponseEnvelopeInterceptor } from "./common/interceptors/response-envelope.interceptor";
import { buildLoggerParams } from "./common/logging/logger.config";
import { createValidationPipe } from "./common/validation/validation-pipe";
import { EnvironmentVariables, validateEnv } from "./config/env.validation";
import { HealthModule } from "./health/health.module";
import { PantriesModule } from "./pantries/pantries.module";
import { PrismaModule } from "./prisma/prisma.module";
import { ReceiptsModule } from "./receipts/receipts.module";
import { UsersModule } from "./users/users.module";

type Config = ConfigService<EnvironmentVariables, true>;

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      // Real environment variables always take precedence over the file.
      envFilePath: process.env.NODE_ENV === "test" ? ".env.test" : ".env",
      validate: validateEnv,
    }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: Config) =>
        buildLoggerParams({
          nodeEnv: config.get("NODE_ENV", { infer: true }),
          level: config.get("LOG_LEVEL", { infer: true }),
        }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: Config) => ({
        throttlers: [
          {
            // "default" keeps standard header names (Retry-After, X-RateLimit-*).
            // Only routes using ThrottlerGuard (register/login) are limited.
            name: "default",
            ttl:
              config.get("AUTH_RATE_LIMIT_TTL_SECONDS", { infer: true }) * 1000,
            limit: config.get("AUTH_RATE_LIMIT_MAX", { infer: true }),
          },
        ],
        errorMessage: "Too many attempts, please try again later",
      }),
    }),
    PrismaModule,
    AuthModule,
    UsersModule,
    PantriesModule,
    CatalogModule,
    ReceiptsModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_PIPE, useFactory: createValidationPipe },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
  ],
})
export class AppModule {}
