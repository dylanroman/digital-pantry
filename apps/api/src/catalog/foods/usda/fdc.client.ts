import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import type { EnvironmentVariables } from "../../../config/env.validation";
import {
  type FdcFood,
  type FdcSearchResult,
  isFdcFood,
  isFdcSearchResult,
} from "./fdc.types";

/** FDC_API_KEY is not set, so USDA lookups and imports are turned off. */
export class UsdaImportDisabledError extends Error {}

/** FDC was unreachable, timed out, rate-limited us, or returned bad data. */
export class UsdaUnavailableError extends Error {}

/**
 * Thin client for the USDA FoodData Central REST API. Kept separate from the
 * import and search logic so tests can replace it with a fake.
 */
@Injectable()
export class FdcClient {
  private readonly logger = new Logger(FdcClient.name);

  constructor(
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  /** Returns the food, or `null` when FDC has no food with that id. */
  async getFood(fdcId: number): Promise<FdcFood | null> {
    const body = await this.request(`/food/${fdcId}`, {}, { fdcId });
    if (body === null) return null;
    if (!isFdcFood(body)) throw unexpected();
    return body;
  }

  /** Full-text search over USDA branded foods. */
  async searchFoods(
    query: string,
    pageNumber: number,
    pageSize: number,
  ): Promise<FdcSearchResult> {
    const body = await this.request(
      "/foods/search",
      {
        query,
        dataType: "Branded",
        pageNumber: String(pageNumber),
        pageSize: String(pageSize),
      },
      { query },
    );
    if (body === null || !isFdcSearchResult(body)) throw unexpected();
    return body;
  }

  /** GET with the API key in a header (never the URL, so it can't reach logs). */
  private async request(
    path: string,
    params: Record<string, string>,
    logContext: Record<string, unknown>,
  ): Promise<unknown> {
    const apiKey = this.config.get("FDC_API_KEY", { infer: true });
    if (!apiKey) {
      throw new UsdaImportDisabledError("FDC_API_KEY is not configured");
    }
    const baseUrl = this.config
      .get("FDC_API_BASE_URL", { infer: true })
      .replace(/\/+$/, "");
    const timeoutMs = this.config.get("FDC_TIMEOUT_MS", { infer: true });
    const search = new URLSearchParams(params).toString();
    const url = `${baseUrl}${path}${search ? `?${search}` : ""}`;

    // Typed from fetch, not the global `Response`: @types/node leaves that
    // empty when it expects a DOM lib, and Vercel's build type-checks so.
    let response: Awaited<ReturnType<typeof fetch>>;
    try {
      response = await fetch(url, {
        headers: { "X-Api-Key": apiKey, Accept: "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      this.logger.warn({ ...logContext, err: error }, "FDC request failed");
      throw new UsdaUnavailableError("Could not reach USDA FoodData Central");
    }

    if (response.status === 404) return null;
    if (!response.ok) {
      this.logger.warn(
        { ...logContext, status: response.status },
        "FDC request failed",
      );
      throw new UsdaUnavailableError(
        response.status === 429
          ? "USDA FoodData Central rate limit reached"
          : `USDA FoodData Central returned HTTP ${response.status}`,
      );
    }

    try {
      return await response.json();
    } catch {
      throw new UsdaUnavailableError(
        "USDA FoodData Central returned invalid JSON",
      );
    }
  }
}

function unexpected(): UsdaUnavailableError {
  return new UsdaUnavailableError(
    "USDA FoodData Central returned an unexpected response",
  );
}
