import {
  FdcClient,
  UsdaUnavailableError,
} from "../src/catalog/foods/usda/fdc.client.js";
import type { FdcSearchResult } from "../src/catalog/foods/usda/fdc.types.js";
import {
  createTestApp,
  loadSampleGenericFoods,
  registerUser,
  type RegisteredUser,
  resetDatabase,
  type TestContext,
} from "./utils/test-app.js";

const LIVE_TOTAL = 7;
const liveProduct = (index: number) => ({
  fdcId: 8_000_000 + index,
  description: `Live Product ${index}`,
  dataType: "Branded",
  brandName: "Live Brand",
  brandOwner: "Live Foods",
  foodCategory: "Snacks",
  servingSize: 30,
  servingSizeUnit: "GRM",
  gtinUpc: `0001234500${String(index).padStart(2, "0")}`,
});

/**
 * Fake FDC search over LIVE_TOTAL branded products, paged like the real
 * API. A query of digits finds the product with that barcode, like FDC's
 * search does.
 */
class PagedFdc {
  calls: { query: string; page: number; pageSize: number }[] = [];
  failWith: Error | null = null;

  searchFoods(
    query: string,
    page: number,
    pageSize: number,
  ): Promise<FdcSearchResult> {
    this.calls.push({ query, page, pageSize });
    if (this.failWith) return Promise.reject(this.failWith);
    const all = Array.from({ length: LIVE_TOTAL }, (_, i) => liveProduct(i));
    const foods = /^\d+$/.test(query)
      ? all.filter((food) => food.gtinUpc === query)
      : all.slice((page - 1) * pageSize, page * pageSize);
    return Promise.resolve({
      totalHits: /^\d+$/.test(query) ? foods.length : LIVE_TOTAL,
      currentPage: page,
      totalPages: Math.ceil(LIVE_TOTAL / pageSize),
      foods,
    });
  }

  getFood(): Promise<null> {
    return Promise.resolve(null);
  }
}

interface Hit {
  fdcId: number;
  dataType: "BRANDED" | "FOUNDATION" | "SR_LEGACY";
  foodName: string;
}
interface Meta {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

describe("USDA with only generic foods loaded (e2e)", () => {
  let ctx: TestContext;
  const fdc = new PagedFdc();
  let user: RegisteredUser;

  beforeAll(async () => {
    ctx = await createTestApp((builder) =>
      builder.overrideProvider(FdcClient).useValue(fdc),
    );
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    // Foundation and SR Legacy, but not Branded Foods (as on a small database).
    await loadSampleGenericFoods(ctx.prisma, "FOUNDATION");
    await loadSampleGenericFoods(ctx.prisma, "SR_LEGACY");
    fdc.calls = [];
    fdc.failWith = null;
    user = await registerUser(ctx);
  });

  afterAll(() => ctx.close());

  // Search results are cached per query, so each test searches its own words.
  const search = async (query: string, extra = "") => {
    const res = await ctx
      .http()
      .get(`/usda/foods?query=${encodeURIComponent(query)}${extra}`)
      .set(user.auth)
      .expect(200);
    return res.body as { data: Hit[]; meta: Meta };
  };

  it("lists generic foods first, then live branded products, page after page", async () => {
    const pages: Hit[][] = [];
    let meta: Meta | undefined;
    for (let page = 1; !meta || page <= meta.totalPages; page++) {
      const res = await search("bananas", `&pageSize=2&page=${page}`);
      pages.push(res.data);
      meta = res.meta;
    }
    // 3 local bananas + 7 live products, 2 per page.
    expect(meta).toEqual({
      page: 5,
      pageSize: 2,
      totalItems: 10,
      totalPages: 5,
    });
    expect(pages.map((hits) => hits.length)).toEqual([2, 2, 2, 2, 2]);
    const all = pages.flat();
    expect(all.slice(0, 3).map((hit) => hit.dataType)).toEqual([
      "FOUNDATION",
      "FOUNDATION",
      "SR_LEGACY",
    ]);
    // Every live product once, in order: none skipped or repeated.
    expect(all.slice(3).map((hit) => hit.fdcId)).toEqual(
      Array.from({ length: LIVE_TOTAL }, (_, i) => 8_000_000 + i),
    );
    expect(all.slice(3).every((hit) => hit.dataType === "BRANDED")).toBe(true);
    expect(fdc.calls.every((call) => call.pageSize === 2)).toBe(true);
  });

  it("shows only live products when no generic food has every word", async () => {
    // "Strawberries" alone would match, but nothing local is a brand.
    const res = await search("strawberry cereal");
    expect(res.data.map((hit) => hit.dataType)).toEqual(
      Array<string>(LIVE_TOTAL).fill("BRANDED"),
    );
    expect(res.meta.totalItems).toBe(LIVE_TOTAL);
  });

  it("still finds generic foods when USDA is unavailable", async () => {
    fdc.failWith = new UsdaUnavailableError("rate limit reached");
    const res = await search("banana raw");
    expect(res.data.map((hit) => hit.dataType)).toEqual([
      "FOUNDATION",
      "FOUNDATION",
      "SR_LEGACY",
    ]);
    expect(res.meta.totalItems).toBe(3);

    // With no generic match, the USDA error is reported.
    const down = await ctx
      .http()
      .get("/usda/foods?query=granola")
      .set(user.auth)
      .expect(502);
    expect(down.body.error.code).toBe("USDA_UNAVAILABLE");
  });

  it("looks barcodes up live, since only branded products have them", async () => {
    const res = await ctx
      .http()
      .get("/usda/foods/barcode/000123450003")
      .set(user.auth)
      .expect(200);
    expect((res.body as { data: Hit[] }).data).toMatchObject([
      { fdcId: 8_000_003, foodName: "Live Product 3" },
    ]);
    expect(fdc.calls).toHaveLength(1);
  });

  it("matches receipt lines against generic foods without calling USDA", async () => {
    const res = await ctx
      .http()
      .post("/receipts/match")
      .set(user.auth)
      .send({
        lines: [
          { text: "BANANAS 0.78" },
          { text: "CEREAL 3.99", code: "000123450003" },
        ],
      })
      .expect(200);
    const [bananas, cereal] = (
      res.body as {
        data: {
          candidates: { usdaDataType: string | null; reason: string }[];
        }[];
      }
    ).data;
    expect(bananas.candidates[0]).toMatchObject({
      usdaDataType: "FOUNDATION",
      reason: "search",
    });
    // Printed barcodes need Branded Foods in the local copy.
    expect(cereal.candidates.some((c) => c.reason === "barcode")).toBe(false);
    expect(fdc.calls).toEqual([]);
  });
});
