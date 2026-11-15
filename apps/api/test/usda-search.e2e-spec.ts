import { getOptionsToken } from "@nestjs/throttler";

import {
  FdcClient,
  UsdaImportDisabledError,
  UsdaUnavailableError,
} from "../src/catalog/foods/usda/fdc.client";
import type { FdcSearchResult } from "../src/catalog/foods/usda/fdc.types";
import { FOODS } from "../prisma/seed-data";
import {
  createTestApp,
  registerUser,
  type RegisteredUser,
  resetDatabase,
  type TestContext,
} from "./utils/test-app";

/** Fake FDC search: counts calls so caching can be checked. */
class FakeFdcSearch {
  calls: { query: string; page: number; pageSize: number }[] = [];
  failWith: Error | null = null;

  searchFoods(
    query: string,
    page: number,
    pageSize: number,
  ): Promise<FdcSearchResult> {
    this.calls.push({ query, page, pageSize });
    if (this.failWith) return Promise.reject(this.failWith);
    return Promise.resolve({
      totalHits: 242,
      currentPage: page,
      totalPages: 25,
      foods: [
        {
          fdcId: 2517161,
          description: "Cheerios Cereal",
          dataType: "Branded",
          brandName: "Cheerios",
          brandOwner: "General Mills",
          foodCategory: "Processed Cereal Products",
          servingSize: 20,
          servingSizeUnit: "GRM",
          householdServingFullText: "3/4 cup (20g)",
        },
        {
          // A seeded food, so it's already in the database.
          fdcId: FOODS.oats.fdcId,
          description: "Rolled Oats",
          dataType: "Branded",
          brandName: "",
          brandOwner: "Sunrise Farms",
          foodCategory: "Fish – Unprepared/Unprocessed",
          servingSize: null,
          servingSizeUnit: null,
        },
      ],
    });
  }

  getFood(): Promise<null> {
    return Promise.resolve(null);
  }
}

describe("USDA search (e2e)", () => {
  let ctx: TestContext;
  const fdc = new FakeFdcSearch();
  let user: RegisteredUser;

  const search = (qs: string) =>
    ctx.http().get(`/usda/foods?${qs}`).set(user.auth);

  beforeAll(async () => {
    ctx = await createTestApp((builder) =>
      builder.overrideProvider(FdcClient).useValue(fdc),
    );
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    fdc.calls = [];
    fdc.failWith = null;
    user = await registerUser(ctx);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("returns branded results, marking foods already in the database", async () => {
    const res = await search("query=cheerios&pageSize=10").expect(200);
    expect(fdc.calls).toEqual([{ query: "cheerios", page: 1, pageSize: 10 }]);
    expect(res.body.data).toEqual([
      {
        fdcId: 2517161,
        dataType: "BRANDED",
        foodName: "Cheerios Cereal",
        brandName: "Cheerios",
        categoryName: "Processed Cereal Products",
        servingSize: "20.000",
        servingSizeUnit: "g",
        householdServing: "3/4 cup (20g)",
        foodId: null,
      },
      {
        fdcId: FOODS.oats.fdcId,
        dataType: "BRANDED",
        foodName: "Rolled Oats",
        brandName: "Sunrise Farms",
        categoryName: "Fish - Unprepared/Unprocessed",
        servingSize: null,
        servingSizeUnit: null,
        householdServing: null,
        foodId: FOODS.oats.foodId,
      },
    ]);
    // 242 hits, but only 20 pages of 10 are reachable.
    expect(res.body.meta).toEqual({
      page: 1,
      pageSize: 10,
      totalItems: 200,
      totalPages: 20,
    });
  });

  it("caches identical searches (case-insensitive)", async () => {
    await search("query=Granola%20Bars").expect(200);
    await search("query=granola%20bars").expect(200);
    await search("query=granola%20bars&page=2").expect(200);
    expect(fdc.calls).toHaveLength(2);
  });

  it("validates the query", async () => {
    for (const qs of [
      "",
      "query=a",
      `query=${"x".repeat(101)}`,
      "query=milk&page=21",
      "query=milk&pageSize=26",
      "query=milk&extra=1",
    ]) {
      const res = await search(qs).expect(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    }
    expect(fdc.calls).toEqual([]);
  });

  it("reports USDA failures and missing configuration", async () => {
    fdc.failWith = new UsdaUnavailableError(
      "USDA FoodData Central rate limit reached",
    );
    const down = await search("query=unique-down").expect(502);
    expect(down.body.error).toMatchObject({
      code: "USDA_UNAVAILABLE",
      message: "USDA FoodData Central rate limit reached",
    });

    fdc.failWith = new UsdaImportDisabledError("no key");
    const off = await search("query=unique-off").expect(503);
    expect(off.body.error.code).toBe("USDA_IMPORT_DISABLED");
  });

  it("requires authentication", async () => {
    await ctx.http().get("/usda/foods?query=milk").expect(401);
  });
});

describe("USDA search rate limit (e2e)", () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp((builder) =>
      builder
        .overrideProvider(FdcClient)
        .useValue(new FakeFdcSearch())
        .overrideProvider(getOptionsToken())
        .useValue({
          throttlers: [{ name: "default", ttl: 60_000, limit: 1000 }],
        }),
    );
    await resetDatabase(ctx.prisma);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("allows 30 searches per minute per client", async () => {
    const user = await registerUser(ctx);
    for (let i = 0; i < 30; i++) {
      await ctx
        .http()
        .get(`/usda/foods?query=item${i}`)
        .set(user.auth)
        .expect(200);
    }
    const res = await ctx
      .http()
      .get("/usda/foods?query=one-more")
      .set(user.auth)
      .expect(429);
    expect(res.body.error.code).toBe("TOO_MANY_REQUESTS");
  });
});
