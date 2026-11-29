import { ConfigService } from "@nestjs/config";
import { NestExpressApplication } from "@nestjs/platform-express";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import helmet from "helmet";
import { Logger } from "nestjs-pino";

import {
  EnvironmentVariables,
  NodeEnv,
  parseCorsOrigins,
} from "./config/env.validation.js";

/**
 * HTTP-level configuration shared by main.ts and the e2e tests, so tests run
 * against the same middleware stack as production.
 */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get(ConfigService<EnvironmentVariables, true>);

  app.useLogger(app.get(Logger));
  app.set("trust proxy", config.get("TRUST_PROXY", { infer: true }));
  app.disable("x-powered-by");
  const isProduction =
    config.get("NODE_ENV", { infer: true }) === NodeEnv.Production;
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          // Only force HTTPS sub-resources in production; local dev is plain HTTP.
          upgradeInsecureRequests: isProduction ? [] : null,
        },
      },
    }),
  );

  app.enableCors({
    origin: parseCorsOrigins(config.get("CORS_ORIGINS", { infer: true })),
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type", "X-Request-Id"],
    exposedHeaders: ["X-Request-Id", "Retry-After"],
    credentials: false,
    maxAge: 600,
  });

  if (config.get("SWAGGER_ENABLED", { infer: true })) {
    setupSwagger(app);
  }
}

export function setupSwagger(app: NestExpressApplication): void {
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle("Digital Pantry API")
      .setDescription(
        "REST API for managing shared pantries, pantry inventory, and the food catalog. " +
          "All routes except /auth/register, /auth/login and /health require a Bearer access token.",
      )
      .setVersion("0.1.0")
      .addBearerAuth({ type: "http", scheme: "bearer", bearerFormat: "JWT" })
      .build(),
  );
  SwaggerModule.setup("docs", app, document, {
    jsonDocumentUrl: "docs-json",
    swaggerOptions: { persistAuthorization: true },
  });
}
