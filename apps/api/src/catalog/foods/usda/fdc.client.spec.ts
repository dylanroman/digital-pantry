import type { ConfigService } from "@nestjs/config";
import { Logger } from "@nestjs/common";

import type { EnvironmentVariables } from "../../../config/env.validation.js";
import {
  FdcClient,
  UsdaImportDisabledError,
  UsdaUnavailableError,
} from "./fdc.client.js";

const FOOD = { fdcId: 1, description: "Oats", dataType: "Branded" };

function client(apiKey: string | null = "test-key") {
  const values: Record<string, unknown> = {
    FDC_API_KEY: apiKey ?? undefined,
    FDC_API_BASE_URL: "https://fdc.example/v1/",
    FDC_TIMEOUT_MS: 5000,
  };
  const config = { get: (key: string) => values[key] };
  return new FdcClient(
    config as unknown as ConfigService<EnvironmentVariables, true>,
  );
}

const respond = (status: number, body: unknown) =>
  jest.spyOn(global, "fetch").mockResolvedValue(
    new Response(typeof body === "string" ? body : JSON.stringify(body), {
      status,
    }),
  );

describe("FdcClient", () => {
  beforeAll(() => {
    jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it("fetches a food, sending the API key in a header (not the URL)", async () => {
    const fetchMock = respond(200, FOOD);
    await expect(client().getFood(1)).resolves.toEqual(FOOD);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("https://fdc.example/v1/food/1");
    expect(url).not.toContain("test-key");
    expect((init?.headers as Record<string, string>)["X-Api-Key"]).toBe(
      "test-key",
    );
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("searches branded foods with query parameters and validates the response", async () => {
    const fetchMock = respond(200, {
      totalHits: 1,
      currentPage: 2,
      totalPages: 1,
      foods: [
        { fdcId: 7, description: "Oat Milk", foodCategory: "Plant Based Milk" },
      ],
    });
    const result = await client().searchFoods("oat milk", 2, 5);
    expect(result.foods[0]?.description).toBe("Oat Milk");
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(
      "https://fdc.example/v1/foods/search?query=oat+milk&dataType=Branded&pageNumber=2&pageSize=5",
    );
    expect((init?.headers as Record<string, string>)["X-Api-Key"]).toBe(
      "test-key",
    );

    respond(200, { foods: "nope" });
    await expect(client().searchFoods("x", 1, 5)).rejects.toBeInstanceOf(
      UsdaUnavailableError,
    );
  });

  it("returns null when FDC has no such food", async () => {
    respond(404, "");
    await expect(client().getFood(1)).resolves.toBeNull();
  });

  it.each([
    [500, /HTTP 500/],
    [429, /rate limit/],
  ])("treats HTTP %d as unavailable", async (status, message) => {
    respond(status, "");
    await expect(client().getFood(1)).rejects.toThrow(message);
  });

  it("treats network errors, timeouts, and bad payloads as unavailable", async () => {
    jest
      .spyOn(global, "fetch")
      .mockRejectedValue(new DOMException("timed out", "TimeoutError"));
    await expect(client().getFood(1)).rejects.toBeInstanceOf(
      UsdaUnavailableError,
    );

    respond(200, "not json");
    await expect(client().getFood(1)).rejects.toBeInstanceOf(
      UsdaUnavailableError,
    );

    respond(200, { hello: "world" });
    await expect(client().getFood(1)).rejects.toBeInstanceOf(
      UsdaUnavailableError,
    );
  });

  it("refuses to call FDC without an API key", async () => {
    const fetchMock = respond(200, FOOD);
    await expect(client(null).getFood(1)).rejects.toBeInstanceOf(
      UsdaImportDisabledError,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
