import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { APP_FILTER, APP_INTERCEPTOR, APP_PIPE } from "@nestjs/core";
import { LoggerModule } from "nestjs-pino";

import { AdminModule } from "./admin/admin.module.js";
import { AuthModule } from "./auth/auth.module.js";
import { CatalogModule } from "./catalog/catalog.module.js";
import { AllExceptionsFilter } from "./common/filters/all-exceptions.filter.js";
import { ResponseEnvelopeInterceptor } from "./common/interceptors/response-envelope.interceptor.js";
import { buildLoggerParams } from "./common/logging/logger.config.js";
import { RateLimitModule } from "./common/rate-limit/rate-limit.module.js";
import { createValidationPipe } from "./common/validation/validation-pipe.js";
import { EnvironmentVariables, validateEnv } from "./config/env.validation.js";
import { HealthModule } from "./health/health.module.js";
import { PantriesModule } from "./pantries/pantries.module.js";
import { PrismaModule } from "./prisma/prisma.module.js";
import { ReceiptsModule } from "./receipts/receipts.module.js";
import { RecipesModule } from "./recipes/recipes.module.js";
import { UsersModule } from "./users/users.module.js";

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
    RateLimitModule,
    PrismaModule,
    AuthModule,
    AdminModule,
    UsersModule,
    PantriesModule,
    CatalogModule,
    ReceiptsModule,
    RecipesModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_PIPE, useFactory: createValidationPipe },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
  ],
})
export class AppModule {}
