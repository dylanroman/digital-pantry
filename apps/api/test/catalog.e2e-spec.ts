import { randomUUID } from "node:crypto";

import { BRANDS, FOODS, NUTRIENTS, UNITS } from "../prisma/seed-data.js";
import {
  createTestApp,
  registerUser,
  RegisteredUser,
  resetDatabase,
  TestContext,
} from "./utils/test-app.js";

describe("Food catalog (e2e)", () => {
  let ctx: TestContext;
  let user: RegisteredUser;

  const get = (path: string) => ctx.http().get(path).set(user.auth);

  beforeAll(async () => {
    ctx = await createTestApp();
    await resetDatabase(ctx.prisma);
    user = await registerUser(ctx);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("requires authentication", async () => {
    for (const path of ["/foods", "/brands", "/nutrients", "/units"]) {
      await ctx.http().get(path).expect(401);
    }
  });

  describe("/foods", () => {
    it("lists foods alphabetically with pagination", async () => {
      const res = await get("/foods?pageSize=3").expect(200);
      expect(res.body.meta).toEqual({
        page: 1,
        pageSize: 3,
        totalItems: 8,
        totalPages: 3,
      });
      expect(
        res.body.data.map((f: { foodName: string }) => f.foodName),
      ).toEqual(["Banana", "Black Beans, Canned", "Chunk Light Tuna in Water"]);
      const last = await get("/foods?pageSize=3&page=3").expect(200);
      expect(last.body.data).toHaveLength(2);
      const beyond = await get("/foods?pageSize=3&page=9").expect(200);
      expect(beyond.body.data).toHaveLength(0);
    });

    it("searches, filters, and sorts", async () => {
      const search = await get("/foods?search=bEAn").expect(200);
      expect(
        search.body.data.map((f: { foodName: string }) => f.foodName),
      ).toEqual(["Black Beans, Canned"]);
      // As names are shown: any order, singular or plural.
      const names = async (q: string) =>
        (
          (await get(`/foods?search=${encodeURIComponent(q)}`).expect(200)).body
            .data as { foodName: string }[]
        ).map((food) => food.foodName);
      expect(await names("canned black bean")).toEqual(["Black Beans, Canned"]);
      expect(await names("bananas")).toEqual(["Banana"]);
      expect(await names("Beans, black")).toEqual(["Black Beans, Canned"]);
      expect(await names("black tuna")).toEqual([]);

      const brand = await get(
        `/foods?brandId=${BRANDS.sunrise.brandId}`,
      ).expect(200);
      expect(brand.body.meta.totalItems).toBe(3);

      const unit = await get(`/foods?unitId=${UNITS.ml.unitId}`).expect(200);
      expect(
        unit.body.data.map((f: { foodName: string }) => f.foodName).sort(),
      ).toEqual(["Extra Virgin Olive Oil", "Whole Milk"]);

      const fdc = await get(`/foods?fdcId=${FOODS.tuna.fdcId}`).expect(200);
      expect(fdc.body.data).toHaveLength(1);

      const desc = await get(
        "/foods?sortBy=fdcId&sortOrder=desc&pageSize=1",
      ).expect(200);
      expect(desc.body.data[0].fdcId).toBe(FOODS.oliveOil.fdcId);

      await get("/foods?sortBy=lastSyncedAt").expect(200);
    });

    it("rejects invalid filters", async () => {
      for (const qs of [
        "brandId=abc",
        "fdcId=-1",
        "sortBy=price",
        "pageSize=0",
      ]) {
        await get(`/foods?${qs}`).expect(400);
      }
    });

    it("GET /foods/:id returns nutrients with units", async () => {
      const res = await get(`/foods/${FOODS.milk.foodId}`).expect(200);
      expect(res.body.data).toMatchObject({
        foodId: FOODS.milk.foodId,
        foodName: "Whole Milk",
        servingSize: "240.000",
        servingSizeUnit: UNITS.ml,
      });
      expect(res.body.data.nutrients).toHaveLength(8);
      expect(res.body.data.nutrients).toContainEqual({
        nutrientId: NUTRIENTS.vitaminD.nutrientId,
        nutrientName: "Vitamin D (D2 + D3)",
        amount: "2.9000",
        unit: UNITS.ug,
      });
    });

    it("GET /foods/:id returns 404 / 400", async () => {
      await get(`/foods/${randomUUID()}`).expect(404);
      await get("/foods/123").expect(400);
    });
  });

  describe("/brands", () => {
    it("lists and searches brands", async () => {
      const res = await get("/brands").expect(200);
      expect(
        res.body.data.map((b: { brandName: string }) => b.brandName),
      ).toEqual(["Generic", "Green Valley", "Ocean Catch", "Sunrise Farms"]);
      const search = await get("/brands?search=ocean").expect(200);
      expect(search.body.data).toEqual([BRANDS.oceanCatch]);
    });

    it("GET /brands/:id includes the food count", async () => {
      const res = await get(`/brands/${BRANDS.sunrise.brandId}`).expect(200);
      expect(res.body.data).toEqual({ ...BRANDS.sunrise, foodCount: 3 });
      await get(`/brands/${randomUUID()}`).expect(404);
    });
  });

  describe("/nutrients", () => {
    it("lists, searches, and filters nutrients by unit", async () => {
      const all = await get("/nutrients?pageSize=100").expect(200);
      expect(all.body.meta.totalItems).toBe(9);

      const mg = await get(`/nutrients?unitId=${UNITS.mg.unitId}`).expect(200);
      expect(
        mg.body.data.map((n: { nutrientName: string }) => n.nutrientName),
      ).toEqual(["Calcium, Ca", "Sodium, Na"]);

      const search = await get("/nutrients?search=prot").expect(200);
      expect(search.body.data).toEqual([
        {
          nutrientId: NUTRIENTS.protein.nutrientId,
          nutrientName: "Protein",
          unit: UNITS.g,
        },
      ]);
    });

    it("GET /nutrients/:id", async () => {
      const res = await get(`/nutrients/${NUTRIENTS.energy.nutrientId}`).expect(
        200,
      );
      expect(res.body.data.unit).toEqual(UNITS.kcal);
      await get(`/nutrients/${randomUUID()}`).expect(404);
    });
  });

  describe("/units", () => {
    it("lists and searches units", async () => {
      const res = await get("/units?sortOrder=desc").expect(200);
      expect(
        res.body.data.map((u: { unitName: string }) => u.unitName),
      ).toEqual(["µg", "ml", "mg", "kcal", "g"]);
      const search = await get("/units?search=KC").expect(200);
      expect(search.body.data).toEqual([UNITS.kcal]);
    });

    it("GET /units/:id", async () => {
      await get(`/units/${UNITS.g.unitId}`).expect(200);
      await get(`/units/${randomUUID()}`).expect(404);
    });
  });
});
