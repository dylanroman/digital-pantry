import { afterEach, describe, expect, it, vi } from "vitest";

import { apiRequest, buildUrl } from "./client";
import { ApiError } from "./errors";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("buildUrl", () => {
  it("joins the base URL, path, and non-empty query values", () => {
    vi.stubEnv("API_URL", "http://api.test:4000/");
    expect(
      buildUrl("/foods", {
        search: "oat milk",
        page: 2,
        mine: undefined,
        empty: "",
      }),
    ).toBe("http://api.test:4000/foods?search=oat+milk&page=2");
  });
});

describe("apiRequest", () => {
  it("unwraps the success envelope and sends the bearer token", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        json(200, { success: true, data: [1, 2], meta: { page: 1 } }),
      );

    const result = await apiRequest<number[]>("/pantries", { token: "t0k3n" });

    expect(result).toEqual({ data: [1, 2], meta: { page: 1 } });
    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect((init?.headers as Record<string, string>).Authorization).toBe(
      "Bearer t0k3n",
    );
    expect(init?.cache).toBe("no-store");
  });

  it("sends JSON bodies", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(json(201, { success: true, data: { id: 1 } }));
    await apiRequest("/pantries", {
      method: "POST",
      body: { pantryName: "Home" },
    });
    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe('{"pantryName":"Home"}');
    expect((init?.headers as Record<string, string>)["Content-Type"]).toBe(
      "application/json",
    );
  });

  it("returns undefined for 204", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(null, { status: 204 }),
    );
    await expect(apiRequest("/x", { method: "DELETE" })).resolves.toEqual({
      data: undefined,
    });
  });

  it("throws ApiError with the API's code, message, and details", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json(409, {
        success: false,
        error: { code: "CONFLICT", message: "Duplicate", details: [] },
      }),
    );
    await expect(apiRequest("/x")).rejects.toMatchObject({
      status: 409,
      code: "CONFLICT",
      message: "Duplicate",
    });
  });

  it("reports an unreachable API", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(
      new TypeError("fetch failed"),
    );
    const error = await apiRequest("/x").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 503, code: "API_UNREACHABLE" });
  });
});
