import {
  FdcClient,
  UsdaImportDisabledError,
} from "../src/catalog/foods/usda/fdc.client.js";
import { FOODS } from "../prisma/seed-data.js";
import {
  addMember,
  createPantry,
  createTestApp,
  createUserFood,
  loadSampleFdcProducts,
  loadSampleGenericFoods,
  registerUser,
  type RegisteredUser,
  resetDatabase,
  type TestContext,
} from "./utils/test-app.js";

/** FDC must not be called while the local copy is loaded; no API key. */
class OfflineFdc {
  searches = 0;
  searchFoods(): Promise<never> {
    this.searches++;
    return Promise.reject(new UsdaImportDisabledError("not configured"));
  }
  getFood(): Promise<never> {
    return Promise.reject(new UsdaImportDisabledError("not configured"));
  }
}

interface Hit {
  fdcId: number;
  dataType: "BRANDED" | "FOUNDATION" | "SR_LEGACY";
  foodName: string;
  brandName: string | null;
  categoryName: string | null;
  servingSize: string | null;
  servingSizeUnit: string | null;
  foodId: string | null;
}
interface Candidate extends Omit<Hit, "fdcId" | "dataType"> {
  fdcId: number | null;
  usdaDataType: Hit["dataType"] | null;
  reason: string;
  sourceType: string;
}
interface LineMatch {
  text: string;
  expanded: string;
  candidates: Candidate[];
}

describe("Local USDA copy, barcodes and receipts (e2e)", () => {
  let ctx: TestContext;
  const fdc = new OfflineFdc();
  let user: RegisteredUser;

  beforeAll(async () => {
    ctx = await createTestApp((builder) =>
      builder.overrideProvider(FdcClient).useValue(fdc),
    );
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    await loadSampleFdcProducts(ctx.prisma);
    fdc.searches = 0;
    user = await registerUser(ctx);
  });

  afterAll(() => ctx.close());

  const search = (query: string, extra = "") =>
    ctx
      .http()
      .get(`/usda/foods?query=${encodeURIComponent(query)}${extra}`)
      .set(user.auth);
  const barcode = (code: string) =>
    ctx.http().get(`/usda/foods/barcode/${code}`).set(user.auth);
  const match = (as: RegisteredUser, lines: object[]) =>
    ctx.http().post("/receipts/match").set(as.auth).send({ lines });
  const bulk = (as: RegisteredUser, pantryId: string, items: object[]) =>
    ctx
      .http()
      .post(`/pantries/${pantryId}/foods/bulk`)
      .set(as.auth)
      .send({ items });

  describe("loader", () => {
    it("keeps the newest US version of each product", async () => {
      const stats = await loadSampleFdcProducts(ctx.prisma);
      expect(stats).toEqual({
        brandedRows: 14,
        products: 10,
        withBrand: 9,
        withBarcode: 9,
        withCategory: 8,
        withServing: 9,
      });
      const ids = (
        await ctx.prisma.fdcProduct.findMany({ orderBy: { fdcId: "asc" } })
      ).map((p) => p.fdcId);
      // 6999001: older version of 7000001's barcode; 7000009: discontinued;
      // 7000010: New Zealand; 7000011: blank name.
      expect(ids).toEqual([
        7000001, 7000002, 7000003, 7000004, 7000005, 7000006, 7000007, 7000008,
        7000012, 7000013,
      ]);
    });

    it("stores optional data in 1:0..1 tables, normalized", async () => {
      const cheerios = await ctx.prisma.fdcProduct.findUnique({
        where: { fdcId: 7000001 },
        include: {
          brand: true,
          gtin: true,
          serving: true,
          category: { include: { category: true } },
        },
      });
      expect(cheerios).toMatchObject({
        foodName: "Cheerios Cereal",
        brand: { brandName: "Cheerios" },
        gtin: { gtin: "00016000275263" },
        serving: { unitName: "g" },
        category: { category: { categoryName: "Processed Cereal Products" } },
      });
      expect(cheerios?.serving?.amount.toString()).toBe("20");

      const bare = await ctx.prisma.fdcProduct.findUnique({
        where: { fdcId: 7000012 },
        include: { brand: true, gtin: true, serving: true, category: true },
      });
      expect(bare).toMatchObject({
        foodName: "Store Brand Peanut Butter",
        brand: null,
        gtin: null,
        serving: null,
        category: null,
      });
      // brand_owner is used when brand_name is empty; long GS1 text isn't a category.
      expect(
        await ctx.prisma.fdcProductBrand.findUnique({
          where: { fdcId: 7000003 },
        }),
      ).toMatchObject({ brandName: "Oat Farms Co." });
      expect(
        await ctx.prisma.fdcProductCategory.findUnique({
          where: { fdcId: 7000013 },
        }),
      ).toBeNull();
    });

    it("replaces the previous copy when run again", async () => {
      await loadSampleFdcProducts(ctx.prisma);
      expect(await ctx.prisma.fdcProduct.count()).toBe(10);
    });
  });

  describe("Foundation and SR Legacy foods", () => {
    beforeEach(async () => {
      await loadSampleGenericFoods(ctx.prisma, "FOUNDATION");
      await loadSampleGenericFoods(ctx.prisma, "SR_LEGACY");
    });

    it("loads generic foods with their USDA food group, serving and nutrients", async () => {
      expect(await loadSampleGenericFoods(ctx.prisma, "FOUNDATION")).toEqual({
        // Strawberries listed twice (newest kept); QC material and the
        // sample row skipped.
        products: 4,
        withCategory: 4,
        withPortion: 1,
        // Specific gravity (unknown unit) and a negative amount skipped.
        nutrientAmounts: 7,
      });
      expect(await loadSampleGenericFoods(ctx.prisma, "SR_LEGACY")).toEqual({
        products: 3,
        withCategory: 3,
        withPortion: 3,
        nutrientAmounts: 6,
      });
      const counts = await ctx.prisma.fdcProduct.groupBy({
        by: ["dataType"],
        _count: true,
        orderBy: { dataType: "asc" },
      });
      expect(counts.map((c) => [c.dataType, c._count])).toEqual([
        ["BRANDED", 10],
        ["FOUNDATION", 4],
        ["SR_LEGACY", 3],
      ]);
      const servings = await ctx.prisma.fdcProductServing.findMany({
        where: { fdcId: { in: [1105314, 1105073, 173944, 171287, 170000] } },
        orderBy: { fdcId: "asc" },
      });
      expect(
        servings.map((s) => [s.fdcId, s.amount.toString(), s.unitName]),
      ).toEqual([
        [170000, "110", "g"], // "medium" beats the first portion
        [171287, "50", "g"], // the only portion
        [173944, "118", "g"], // "medium"
        [1105073, "100", "g"], // no portions: per 100 g
        [1105314, "115", "g"], // "Peeled"
      ]);
      expect(
        await ctx.prisma.category.findUnique({
          where: { categoryName: "Fruits and Fruit Juices" },
        }),
      ).not.toBeNull();
    });

    it("reloading one dataset keeps the others", async () => {
      await loadSampleFdcProducts(ctx.prisma);
      expect(
        await ctx.prisma.fdcProduct.count({ where: { dataType: "SR_LEGACY" } }),
      ).toBe(3);
      await loadSampleGenericFoods(ctx.prisma, "SR_LEGACY");
      expect(
        await ctx.prisma.fdcProduct.count({ where: { dataType: "BRANDED" } }),
      ).toBe(10);
    });

    it("ranks Foundation foods first, then SR Legacy, then branded", async () => {
      const hits = async (query: string) =>
        ((await search(query).expect(200)).body as { data: Hit[] }).data;
      const bananas = await hits("bananas");
      expect(bananas.map((h) => h.dataType)).toEqual([
        "FOUNDATION",
        "FOUNDATION",
        "SR_LEGACY",
      ]);
      expect(bananas.find((h) => h.fdcId === 1105314)).toMatchObject({
        foodName: "Bananas, ripe and slightly ripe, raw",
        brandName: null,
        categoryName: "Fruits and Fruit Juices",
        servingSize: "115.000",
      });
      // Singular/plural, and SR Legacy when Foundation has no match.
      expect((await hits("banana"))[0].dataType).toBe("FOUNDATION");
      expect((await hits("strawberry"))[0]).toMatchObject({
        foodName: "Strawberries, raw",
        dataType: "FOUNDATION",
      });
      expect((await hits("onion"))[0]).toMatchObject({
        foodName: "Onions, raw",
        dataType: "SR_LEGACY",
      });
      // Foundation can't match a brand, so branded products stay first there.
      expect((await hits("cheerios"))[0].dataType).toBe("BRANDED");
    });

    it("imports a generic food completely from the local copy", async () => {
      const pantryId = await createPantry(ctx, user);
      const res = await ctx
        .http()
        .post(`/pantries/${pantryId}/foods`)
        .set(user.auth)
        .send({ fdcId: 173944, quantity: "6" })
        .expect(201);
      const food = (res.body as { data: { food: Record<string, unknown> } })
        .data.food;
      expect(food).toMatchObject({
        fdcId: 173944,
        usdaDataType: "SR_LEGACY",
        sourceType: "USDA_BRANDED",
        foodName: "Bananas, raw",
        brand: null,
        category: { categoryName: "Fruits and Fruit Juices" },
        servingSize: "118.000",
        servingSizeUnit: { unitName: "g" },
      });
      const detail = await ctx
        .http()
        .get(`/foods/${food.foodId as string}`)
        .set(user.auth)
        .expect(200);
      const nutrients = (
        detail.body as {
          data: {
            nutrients: {
              nutrientName: string;
              amount: string;
              unit: { unitName: string };
            }[];
          };
        }
      ).data.nutrients.map((n) => [n.nutrientName, n.amount, n.unit.unitName]);
      // Per 100 g x 118 g. No USDA call: the fake FDC client would fail.
      expect(nutrients).toEqual([
        ["Energy", "105.0200", "kcal"],
        ["Potassium, K", "422.4400", "mg"],
        ["Protein", "1.2862", "g"],
      ]);
    });

    it("prefers a Foundation food over a matching food already in the catalog", async () => {
      const pantryId = await createPantry(ctx, user);
      // Import SR Legacy bananas, so they're a catalog food.
      await ctx
        .http()
        .post(`/pantries/${pantryId}/foods`)
        .set(user.auth)
        .send({ fdcId: 173944, quantity: "1" })
        .expect(201);
      const res = await match(user, [{ text: "BANANAS" }]).expect(200);
      const [line] = (res.body as { data: LineMatch[] }).data;
      expect(line.candidates[0].usdaDataType).toBe("FOUNDATION");
      expect(line.candidates.find((c) => c.fdcId === 173944)?.reason).toBe(
        "catalog",
      );
    });

    it("matches produce on receipts", async () => {
      const res = await match(user, [
        { text: "BANANAS 0.78" },
        { text: "STRAWB 1LB 3.99" },
      ]).expect(200);
      const [bananas, berries] = (res.body as { data: LineMatch[] }).data;
      expect(bananas.candidates.map((c) => c.usdaDataType)).toEqual([
        "FOUNDATION",
        "FOUNDATION",
        "SR_LEGACY",
      ]);
      expect(bananas.candidates[0].reason).toBe("search");
      expect(berries.candidates[0]).toMatchObject({
        foodName: "Strawberries, raw",
        usdaDataType: "FOUNDATION",
      });
    });
  });

  describe("GET /usda/foods (local copy)", () => {
    it("searches name and brand without calling USDA", async () => {
      const res = await search("cheerios").expect(200);
      const body = res.body as { data: Hit[]; meta: { totalItems: number } };
      expect(body.data.map((hit) => hit.fdcId)).toEqual([7000001, 7000002]);
      expect(body.meta.totalItems).toBe(2);
      expect(body.data[0]).toEqual({
        fdcId: 7000001,
        dataType: "BRANDED",
        foodName: "Cheerios Cereal",
        brandName: "Cheerios",
        categoryName: "Processed Cereal Products",
        servingSize: "20.000",
        servingSizeUnit: "g",
        householdServing: null,
        foodId: null,
      });
      expect(fdc.searches).toBe(0);
    });

    it("requires every word, in any order, across name and brand", async () => {
      const res = await search("milk great value").expect(200);
      expect((res.body as { data: Hit[] }).data.map((h) => h.fdcId)).toEqual([
        7000004,
      ]);
    });

    it("tolerates typos", async () => {
      const res = await search("cheerois").expect(200);
      expect(
        (res.body as { data: Hit[] }).data.map((h) => h.foodName),
      ).toContain("Cheerios Cereal");
    });

    it("pages through results", async () => {
      const res = await search("milk", "&pageSize=1&page=2").expect(200);
      const body = res.body as { data: Hit[]; meta: { totalItems: number } };
      expect(body.meta.totalItems).toBe(3);
      expect(body.data).toHaveLength(1);
    });

    it("finds nothing for words too short to index", async () => {
      const res = await search("2% of").expect(200);
      expect((res.body as { data: Hit[] }).data).toEqual([]);
    });
  });

  describe("GET /usda/foods/barcode/:code", () => {
    it("finds a product by UPC-A, EAN-13 or GTIN-14", async () => {
      for (const code of ["016000275263", "0016000275263", "00016000275263"]) {
        const res = await barcode(code).expect(200);
        expect((res.body as { data: Hit[] }).data.map((h) => h.fdcId)).toEqual([
          7000001,
        ]);
      }
    });

    it("finds a product stored as UPC-E", async () => {
      const res = await barcode("04252614").expect(200);
      expect((res.body as { data: Hit[] }).data[0]).toMatchObject({
        fdcId: 7000008,
        foodName: "Cranberry Juice Cocktail",
      });
    });

    it("returns an empty list for unknown codes and 400 for non-codes", async () => {
      expect((await barcode("012345678905").expect(200)).body.data).toEqual([]);
      await barcode("abc").expect(400);
      await barcode("12345").expect(400);
    });

    it("marks products that are already imported", async () => {
      const pantryId = await createPantry(ctx, user);
      const added = await ctx
        .http()
        .post(`/pantries/${pantryId}/foods`)
        .set(user.auth)
        .send({ fdcId: 7000001, quantity: "1" })
        .expect(201);
      const res = await barcode("016000275263").expect(200);
      expect((res.body as { data: Hit[] }).data[0].foodId).toBe(
        (added.body as { data: { foodId: string } }).data.foodId,
      );
    });
  });

  it("imports from the local copy when no FDC key is configured", async () => {
    const pantryId = await createPantry(ctx, user);
    const res = await ctx
      .http()
      .post(`/pantries/${pantryId}/foods`)
      .set(user.auth)
      .send({ fdcId: 7000004, quantity: "1" })
      .expect(201);
    const { food } = (res.body as { data: { food: Record<string, unknown> } })
      .data;
    expect(food).toMatchObject({
      fdcId: 7000004,
      foodName: "Great Value Whole Milk",
      sourceType: "USDA_BRANDED",
      brand: { brandName: "Great Value" },
      category: { categoryName: "Milk" },
      servingSize: "240.000",
      servingSizeUnit: { unitName: "ml" },
    });
    // A product that isn't in the local copy still needs USDA.
    await ctx
      .http()
      .post(`/pantries/${pantryId}/foods`)
      .set(user.auth)
      .send({ fdcId: 1234567, quantity: "1" })
      .expect(503);
  });

  describe("POST /receipts/match", () => {
    it("expands abbreviations and suggests USDA products", async () => {
      const res = await match(user, [
        { text: "GV WHL MLK GAL 3.48 F" },
        { text: "SMPL TRTH ORG LG BRWN EGGS" },
        { text: "ZZZQX" },
      ]).expect(200);
      const [milk, eggs, unknown] = (res.body as { data: LineMatch[] }).data;
      expect(milk.expanded).toBe("great value whole milk");
      expect(milk.candidates[0]).toMatchObject({
        fdcId: 7000004,
        foodId: null,
        sourceType: "USDA_BRANDED",
        foodName: "Great Value Whole Milk",
        reason: "search",
      });
      expect(eggs.candidates[0]).toMatchObject({ fdcId: 7000006 });
      expect(unknown.candidates).toEqual([]);
    });

    it("matches a printed UPC, even without its check digit", async () => {
      const res = await match(user, [
        { text: "07874235186 GV WHL MLK", code: "07874235186" },
      ]).expect(200);
      expect(
        (res.body as { data: LineMatch[] }).data[0].candidates[0],
      ).toMatchObject({ fdcId: 7000004, reason: "barcode" });
    });

    it("suggests foods already in the catalog", async () => {
      const res = await match(user, [{ text: "WHL MLK" }]).expect(200);
      const names = (res.body as { data: LineMatch[] }).data[0].candidates.map(
        (c) => `${c.reason}:${c.foodName}`,
      );
      expect(names).toContain(`catalog:${FOODS.milk.foodName}`);
    });

    it("remembers confirmed lines: yours first, and other people's USDA picks", async () => {
      const pantryId = await createPantry(ctx, user);
      const custom = await createUserFood(
        ctx.prisma,
        user.userId,
        "Grandma Milk",
      );
      await bulk(user, pantryId, [
        { foodId: custom.foodId, quantity: "1", receiptLine: "HSE MLK 2.99 F" },
        { fdcId: 7000005, quantity: "1", receiptLine: "KRO 2% RF MLK HG" },
      ]).expect(200);

      const mine = await match(user, [
        { text: "HSE MLK 1.99" },
        { text: "kro 2% rf mlk hg" },
      ]).expect(200);
      const [house, kroger] = (mine.body as { data: LineMatch[] }).data;
      expect(house.candidates[0]).toMatchObject({
        foodId: custom.foodId,
        reason: "remembered",
      });
      expect(kroger.candidates[0]).toMatchObject({
        fdcId: 7000005,
        reason: "remembered",
      });

      // Someone else gets the USDA pick, but never another user's custom food.
      const other = await registerUser(ctx);
      const theirs = await match(other, [
        { text: "HSE MLK" },
        { text: "KRO 2% RF MLK HG" },
      ]).expect(200);
      const [otherHouse, otherKroger] = (theirs.body as { data: LineMatch[] })
        .data;
      expect(otherHouse.candidates.map((c) => c.foodId)).not.toContain(
        custom.foodId,
      );
      expect(otherKroger.candidates[0]).toMatchObject({
        fdcId: 7000005,
        reason: "remembered",
      });
    });

    it("validates the lines", async () => {
      await match(user, []).expect(400);
      await match(user, [{ text: "" }]).expect(400);
      await match(user, [{ text: "MILK", code: "12AB" }]).expect(400);
      await match(user, [{ text: "MILK", extra: true }]).expect(400);
      await match(
        user,
        Array.from({ length: 81 }, () => ({ text: "MILK" })),
      ).expect(400);
    });
  });

  describe("GET /pantries/:pantryId/foods/barcode/:code", () => {
    const findByBarcode = (
      as: RegisteredUser,
      pantryId: string,
      code: string,
    ) =>
      ctx
        .http()
        .get(`/pantries/${pantryId}/foods/barcode/${code}`)
        .set(as.auth);
    const names = (res: { body: unknown }) =>
      (res.body as { data: { food: { foodName: string } }[] }).data.map(
        (row) => row.food.foodName,
      );

    it("finds the pantry item for a scanned package, in any barcode form", async () => {
      const pantryId = await createPantry(ctx, user);
      const added = await ctx
        .http()
        .post(`/pantries/${pantryId}/foods`)
        .set(user.auth)
        .send({ fdcId: 7000001, quantity: "2" })
        .expect(201);
      expect(
        (added.body as { data: { food: { barcode: string } } }).data.food
          .barcode,
      ).toBe("00016000275263");

      for (const code of ["016000275263", "0016000275263", "00016000275263"]) {
        const res = await findByBarcode(user, pantryId, code).expect(200);
        expect(names(res)).toEqual(["Cheerios Cereal"]);
        expect(
          (res.body as { data: { quantity: string }[] }).data[0].quantity,
        ).toBe("2.000");
      }
    });

    it("also matches through the local copy when a food has no stored barcode", async () => {
      const pantryId = await createPantry(ctx, user);
      const added = await ctx
        .http()
        .post(`/pantries/${pantryId}/foods`)
        .set(user.auth)
        .send({ fdcId: 7000002, quantity: "1" })
        .expect(201);
      await ctx.prisma.foodBarcode.deleteMany({
        where: {
          foodId: (added.body as { data: { foodId: string } }).data.foodId,
        },
      });
      const res = await findByBarcode(user, pantryId, "016000124790").expect(
        200,
      );
      expect(names(res)).toEqual(["Honey Nut Cheerios"]);
    });

    it("returns nothing for other barcodes and other pantries", async () => {
      const pantryId = await createPantry(ctx, user);
      const other = await createPantry(ctx, user, "Other");
      await ctx
        .http()
        .post(`/pantries/${other}/foods`)
        .set(user.auth)
        .send({ fdcId: 7000001, quantity: "1" })
        .expect(201);
      expect(
        names(await findByBarcode(user, pantryId, "016000275263").expect(200)),
      ).toEqual([]);
      expect(
        names(await findByBarcode(user, other, "012345678905").expect(200)),
      ).toEqual([]);
    });

    it("checks access and the code", async () => {
      const pantryId = await createPantry(ctx, user);
      const stranger = await registerUser(ctx);
      await findByBarcode(stranger, pantryId, "016000275263").expect(404);
      await findByBarcode(user, pantryId, "abc").expect(400);
      await findByBarcode(user, pantryId, "12345").expect(400);
    });
  });

  describe("POST /pantries/:pantryId/foods/bulk", () => {
    it("adds foods, imports fdcIds, sums repeats and adds to existing quantities", async () => {
      const pantryId = await createPantry(ctx, user);
      await ctx
        .http()
        .post(`/pantries/${pantryId}/foods`)
        .set(user.auth)
        .send({ foodId: FOODS.milk.foodId, quantity: "1.5" })
        .expect(201);

      const res = await bulk(user, pantryId, [
        { foodId: FOODS.milk.foodId, quantity: "1" },
        { fdcId: 7000001, quantity: "2" },
        { fdcId: 7000001, quantity: "0.5" },
      ]).expect(200);
      const rows = (
        res.body as {
          data: { quantity: string; food: { foodName: string } }[];
        }
      ).data.map((row) => [row.food.foodName, row.quantity]);
      expect(rows).toEqual([
        ["Cheerios Cereal", "2.500"],
        [FOODS.milk.foodName, "2.500"],
      ]);
    });

    it("validates items", async () => {
      const pantryId = await createPantry(ctx, user);
      await bulk(user, pantryId, []).expect(400);
      await bulk(user, pantryId, [{ quantity: "1" }]).expect(400);
      await bulk(user, pantryId, [
        { foodId: FOODS.milk.foodId, fdcId: 7000001, quantity: "1" },
      ]).expect(400);
      await bulk(user, pantryId, [
        { foodId: FOODS.milk.foodId, quantity: "0" },
      ]).expect(400);
      expect(await ctx.prisma.pantryFood.count({ where: { pantryId } })).toBe(
        0,
      );
    });

    it("rejects a total over DECIMAL(12,3) without changing anything", async () => {
      const pantryId = await createPantry(ctx, user);
      await bulk(user, pantryId, [
        { foodId: FOODS.milk.foodId, quantity: "999999999" },
      ]).expect(200);
      const res = await bulk(user, pantryId, [
        { foodId: FOODS.oats.foodId, quantity: "1" },
        { foodId: FOODS.milk.foodId, quantity: "999999999" },
      ]).expect(400);
      expect((res.body as { error: { code: string } }).error.code).toBe(
        "VALIDATION_ERROR",
      );
      expect(await ctx.prisma.pantryFood.count({ where: { pantryId } })).toBe(
        1,
      );
    });

    it("hides other people's foods and pantries", async () => {
      const pantryId = await createPantry(ctx, user);
      const other = await registerUser(ctx);
      const secret = await createUserFood(ctx.prisma, other.userId, "Secret");
      await bulk(user, pantryId, [
        { foodId: secret.foodId, quantity: "1" },
      ]).expect(404);
      await bulk(other, pantryId, [
        { foodId: FOODS.milk.foodId, quantity: "1" },
      ]).expect(404);

      // Members can add.
      await addMember(ctx, user, other, pantryId);
      await bulk(other, pantryId, [
        { foodId: FOODS.milk.foodId, quantity: "1" },
      ]).expect(200);
    });
  });
});
