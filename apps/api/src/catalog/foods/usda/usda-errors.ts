import {
  BadGatewayException,
  ServiceUnavailableException,
} from "@nestjs/common";

import { UsdaImportDisabledError, UsdaUnavailableError } from "./fdc.client.js";

/** Maps FDC client failures to API errors (503 not configured, 502 upstream). */
export function toUsdaHttpError(
  error: unknown,
  notConfiguredMessage: string,
): unknown {
  if (error instanceof UsdaImportDisabledError) {
    return new ServiceUnavailableException({
      code: "USDA_IMPORT_DISABLED",
      message: notConfiguredMessage,
    });
  }
  if (error instanceof UsdaUnavailableError) {
    return new BadGatewayException({
      code: "USDA_UNAVAILABLE",
      message: error.message,
    });
  }
  return error;
}
