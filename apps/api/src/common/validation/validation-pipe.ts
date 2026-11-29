import { ValidationPipe } from "@nestjs/common";

import { validationExceptionFactory } from "./validation-exception.factory.js";

/**
 * Global validation: DTO-only input, unknown fields rejected (400),
 * query strings converted to their declared types.
 */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    stopAtFirstError: false,
    exceptionFactory: validationExceptionFactory,
  });
}
