import { BadRequestException, ValidationError } from "@nestjs/common";

import { ErrorDetailDto } from "../dto/error-response.dto.js";

function flatten(errors: ValidationError[], parentPath = ""): ErrorDetailDto[] {
  return errors.flatMap((error) => {
    const field = parentPath
      ? `${parentPath}.${error.property}`
      : error.property;
    const own: ErrorDetailDto[] = error.constraints
      ? [{ field, messages: Object.values(error.constraints) }]
      : [];
    return [...own, ...flatten(error.children ?? [], field)];
  });
}

/** Produces the consistent VALIDATION_ERROR body used by every endpoint. */
export function validationExceptionFactory(
  errors: ValidationError[],
): BadRequestException {
  return new BadRequestException({
    code: "VALIDATION_ERROR",
    message: "Request validation failed",
    details: flatten(errors),
  });
}

/** A VALIDATION_ERROR for rules that span several fields (checked in services). */
export function validationError(
  field: string,
  message: string,
): BadRequestException {
  return new BadRequestException({
    code: "VALIDATION_ERROR",
    message: "Request validation failed",
    details: [{ field, messages: [message] }],
  });
}
