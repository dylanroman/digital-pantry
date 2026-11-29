import { applyDecorators, HttpStatus, Type } from "@nestjs/common";
import { ApiExtraModels, ApiResponse, getSchemaPath } from "@nestjs/swagger";

import { ErrorResponseDto } from "../dto/error-response.dto.js";
import { PaginationMetaDto } from "../dto/pagination.dto.js";

/** Documents a `{ success: true, data: Model }` (or `Model[]`) response. */
export function ApiEnvelopeResponse(
  model: Type<unknown>,
  options: {
    status?: HttpStatus;
    description?: string;
    isArray?: boolean;
  } = {},
) {
  const ref = { $ref: getSchemaPath(model) };
  return applyDecorators(
    ApiExtraModels(model),
    ApiResponse({
      status: options.status ?? HttpStatus.OK,
      description: options.description ?? "Success",
      schema: {
        type: "object",
        required: ["success", "data"],
        properties: {
          success: { type: "boolean", example: true },
          data: options.isArray ? { type: "array", items: ref } : ref,
        },
      },
    }),
  );
}

/** Documents a `{ success: true, data: Model[], meta }` response. */
export function ApiPaginatedResponse(
  model: Type<unknown>,
  description = "Success",
) {
  return applyDecorators(
    ApiExtraModels(model, PaginationMetaDto),
    ApiResponse({
      status: HttpStatus.OK,
      description,
      schema: {
        type: "object",
        required: ["success", "data", "meta"],
        properties: {
          success: { type: "boolean", example: true },
          data: { type: "array", items: { $ref: getSchemaPath(model) } },
          meta: { $ref: getSchemaPath(PaginationMetaDto) },
        },
      },
    }),
  );
}

const ERROR_DESCRIPTIONS: Partial<Record<HttpStatus, string>> = {
  [HttpStatus.BAD_REQUEST]: "Validation failed (code VALIDATION_ERROR)",
  [HttpStatus.UNAUTHORIZED]: "Missing, invalid, or expired access token",
  [HttpStatus.FORBIDDEN]:
    "Authenticated but not allowed to perform this action",
  [HttpStatus.NOT_FOUND]: "Resource not found or not accessible to the caller",
  [HttpStatus.CONFLICT]: "Request conflicts with the current state",
  [HttpStatus.TOO_MANY_REQUESTS]: "Rate limit exceeded",
  [HttpStatus.UNPROCESSABLE_ENTITY]:
    "The USDA food can't be imported (UNSUPPORTED_USDA_FOOD: not a branded food)",
  [HttpStatus.BAD_GATEWAY]:
    "USDA FoodData Central failed, timed out, or rate-limited the import (USDA_UNAVAILABLE)",
  [HttpStatus.SERVICE_UNAVAILABLE]:
    "Importing from USDA is not configured (USDA_IMPORT_DISABLED)",
};

/** Documents the error envelope for each listed status code. */
export function ApiErrorResponses(...statuses: HttpStatus[]) {
  return applyDecorators(
    ...statuses.map((status) =>
      ApiResponse({
        status,
        description: ERROR_DESCRIPTIONS[status] ?? "Error",
        type: ErrorResponseDto,
      }),
    ),
  );
}
