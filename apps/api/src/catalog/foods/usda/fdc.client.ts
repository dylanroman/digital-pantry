import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import type { EnvironmentVariables } from "../../../config/env.validation";
import { type FdcFood, isFdcFood } from "./fdc.types";

/** FDC_API_KEY is not set, so importing from USDA is turned off. */
export class UsdaImportDisabledError extends Error {}

/** FDC was unreachable, timed out, rate-limited us, or returned bad data. */
export class UsdaUnavailableError extends Error {}

/**
 * Thin client for the USDA FoodData Central REST API. Kept separate from the
 * import logic so tests can replace it with a fake (no network in tests).
 */
@Injectable()
export class FdcClient {
  private readonly logger = new Logger(FdcClient.name);

  constructor(
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  /** Returns the food, or `null` when FDC has no food with that id. */
  async getFood(fdcId: number): Promise<FdcFood | null> {
    const apiKey = this.config.get("FDC_API_KEY", { infer: true });
    if (!apiKey) {
      throw new UsdaImportDisabledError("FDC_API_KEY is not configured");
    }
    const baseUrl = this.config
      .get("FDC_API_BASE_URL", { infer: true })
      .replace(/\/+$/, "");
    const timeoutMs = this.config.get("FDC_TIMEOUT_MS", { infer: true });

    let response: Response;
    try {
      // The key goes in a header, not the URL, so it never shows up in logs.
      response = await fetch(`${baseUrl}/food/${fdcId}`, {
        headers: { "X-Api-Key": apiKey, Accept: "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      this.logger.warn({ fdcId, err: error }, "FDC request failed");
      throw new UsdaUnavailableError("Could not reach USDA FoodData Central");
    }

    if (response.status === 404) return null;
    if (!response.ok) {
      this.logger.warn(
        { fdcId, status: response.status },
        "FDC request failed",
      );
      throw new UsdaUnavailableError(
        response.status === 429
          ? "USDA FoodData Central rate limit reached"
          : `USDA FoodData Central returned HTTP ${response.status}`,
      );
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new UsdaUnavailableError(
        "USDA FoodData Central returned invalid JSON",
      );
    }
    if (!isFdcFood(body)) {
      throw new UsdaUnavailableError(
        "USDA FoodData Central returned an unexpected response",
      );
    }
    return body;
  }
}
