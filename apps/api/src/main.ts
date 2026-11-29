import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { NestExpressApplication } from "@nestjs/platform-express";
import { Logger } from "nestjs-pino";

import { AppModule } from "./app.module.js";
import { configureApp } from "./app.setup.js";
import { EnvironmentVariables } from "./config/env.validation.js";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });
  configureApp(app);
  app.enableShutdownHooks();

  const config = app.get(ConfigService<EnvironmentVariables, true>);
  const port = config.get("PORT", { infer: true });
  await app.listen(port);

  const logger = app.get(Logger);
  logger.log(
    `Digital Pantry API listening on http://localhost:${port}`,
    "Bootstrap",
  );
  if (config.get("SWAGGER_ENABLED", { infer: true })) {
    logger.log(
      `Swagger UI available at http://localhost:${port}/docs`,
      "Bootstrap",
    );
  }
}

void bootstrap();
