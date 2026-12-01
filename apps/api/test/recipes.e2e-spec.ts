import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { join } from "node:path";

import { PasswordService } from "../src/auth/password.service.js";
import { FOODS } from "../prisma/seed-data.js";
import type { WikiPage } from "../src/recipes/import/cookbook.js";
import { readDump } from "../src/recipes/import/dump.js";
import { loadRecipes } from "../src/recipes/import/load.js";
import { IngredientsService } from "../src/recipes/ingredients.service.js";
import {
  addMember,
  createPantry,
  createTestApp,
  createUserFood,
  registerUser,
  RegisteredUser,
  resetDatabase,
  TestContext,
} from "./utils/test-app.js";

interface Recipe {
  recipeId: string;
  title: string;
  requiredCount: number;
  haveCount: number | null;
  rating: { average: number | null; count: number };
}

async function fixture(): Promise<WikiPage[]> {
  const file = join(import.meta.dirname, "fixtures/cookbook/pages.xml");
  const pages: WikiPage[] = [];
  for await (const page of readDump(createReadStream(file))) pages.push(page);
  return pages;
}

describe("Recipes (e2e)", () => {
  let ctx: TestContext;
  let pages: WikiPage[];
  let user: RegisteredUser;
  let member: RegisteredUser;
  let outsider: RegisteredUser;
  let pantryId: string;

  const http = () => ctx.http();
  const list = async (query: object = {}, as = user) => {
    const res = await http()
      .get("/recipes")
      .query(query)
      .set(as.auth)
      .expect(200);
    return (res.body as { data: Recipe[] }).data;
  };
  const find = async (title: string) =>
    (await list({ search: title }))[0].recipeId;
  const add = async (name: string, quantity = "1", pantry = pantryId) => {
    const { foodId } = await createUserFood(ctx.prisma, user.userId, name);
    await http()
      .post(`/pantries/${pantry}/foods`)
      .set(user.auth)
      .send({ foodId, quantity })
      .expect(201);
    return foodId;
  };
  const rate = (id: string, stars: unknown, as = user) =>
    http().post(`/recipes/${id}/rating`).set(as.auth).send({ stars });
  const report = (id: string, reason: string, as = user) =>
    http().post(`/recipes/${id}/reports`).set(as.auth).send({ reason });
  const status = async (id: string) =>
    (await ctx.prisma.recipe.findUniqueOrThrow({ where: { recipeId: id } }))
      .status;
  const adminAuth = async () => {
    const passwordHash = await new PasswordService().hash("Admin-Horse-4242");
    await ctx.prisma.admin.create({
      data: { email: "admin@example.com", passwordHash },
    });
    const res = await http()
      .post("/admin/login")
      .send({ email: "admin@example.com", password: "Admin-Horse-4242" })
      .expect(200);
    const { data } = res.body as { data: { accessToken: string } };
    return { Authorization: `Bearer ${data.accessToken}` };
  };

  beforeAll(async () => {
    ctx = await createTestApp();
    pages = await fixture();
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    ctx.app.get(IngredientsService).forget();
    await loadRecipes(ctx.prisma, pages);
    user = await registerUser(ctx);
    member = await registerUser(ctx);
    outsider = await registerUser(ctx);
    pantryId = await createPantry(ctx, user, "Home");
    await addMember(ctx, user, member, pantryId);
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe("loading", () => {
    it("publishes what passes the checks and holds the rest, with reasons", async () => {
      const result = await loadRecipes(ctx.prisma, pages);
      expect(result).toMatchObject({
        recipes: 7,
        published: 4,
        held: 3,
        awaitingApproval: 1,
      });
      expect(result.heldBy).toMatchObject({
        PRESERVING: 1,
        UNKNOWN_INGREDIENTS: 1,
      });
      expect((await list()).map((r) => r.title).sort()).toEqual([
        "Test Oatmeal",
        "Test Onion Tart",
        "Test Pancakes",
        "Test Pasta",
      ]);
    });

    it("keeps ratings, and what was hidden or removed, when loaded again", async () => {
      const oatmeal = await find("Oatmeal");
      const pasta = await find("Pasta");
      const pancakes = await find("Pancakes");
      await rate(oatmeal, 5).expect(200);
      await report(pasta, "SAFETY").expect(204);
      await ctx.prisma.recipe.update({
        where: { recipeId: pancakes },
        data: { status: "REMOVED" },
      });
      await loadRecipes(
        ctx.prisma,
        pages
          .filter((p) => p.title !== "Test Onion Tart")
          .map((p) =>
            p.title === "Test Oatmeal"
              ? {
                  ...p,
                  revisionId: 9999,
                  text: p.text.replace("2 [[Cookbook:Cup|cups]]", "3 cups"),
                }
              : p,
          ),
      );
      const [only, ...others] = await list();
      expect(others).toEqual([]);
      expect(only).toMatchObject({
        recipeId: oatmeal,
        rating: { average: 5, count: 1 },
      });
      const detail = await http()
        .get(`/recipes/${oatmeal}`)
        .set(user.auth)
        .expect(200);
      expect(detail.text).toContain("3 cups milk");
      expect(await status(pasta)).toBe("HIDDEN");
      expect(await status(pancakes)).toBe("REMOVED");
    });
  });

  describe("matching", () => {
    it("sorts by what the pantry has", async () => {
      await add("Whole Milk");
      await add("Large Eggs");
      await add("Rolled Oats");
      await add("Bananas", "0"); // used up
      const recipes = await list({ pantryId });
      expect(
        recipes.map((r) => [r.title, r.haveCount, r.requiredCount]),
      ).toEqual([
        ["Test Oatmeal", 2, 3],
        ["Test Pancakes", 2, 3], // salt is a staple, butter is optional
        ["Test Onion Tart", 0, 3], // less to buy than the pasta
        ["Test Pasta", 0, 4],
      ]);
      expect((await list()).every((r) => r.haveCount === null)).toBe(true);
    });

    it("can leave out recipes that need shopping", async () => {
      const all = async (query: object = {}) => {
        const res = await http()
          .get("/recipes")
          .query({ pantryId, haveAll: true, ...query })
          .set(user.auth)
          .expect(200);
        return res.body as {
          data: Recipe[];
          meta: { totalItems: number; totalPages: number };
        };
      };
      expect((await all()).data).toEqual([]);
      await add("Whole Milk");
      await add("Large Eggs");
      expect((await all()).data).toEqual([]); // no flour
      await add("All-Purpose Flour");
      // Not the salt (a staple) or the butter (optional).
      const { data, meta } = await all();
      expect(data.map((r) => [r.title, r.haveCount, r.requiredCount])).toEqual([
        ["Test Pancakes", 3, 3],
      ]);
      expect(meta).toMatchObject({ totalItems: 1, totalPages: 1 });
      expect((await all({ search: "pasta" })).data).toEqual([]);
      expect(await list({ pantryId, haveAll: false })).toHaveLength(4);
      for (const query of [{ haveAll: true }, { pantryId, haveAll: "maybe" }]) {
        await http().get("/recipes").query(query).set(user.auth).expect(400);
      }
    });

    it("accepts either of two ingredients, and a specific kind", async () => {
      await add("Creamy Peanut Butter");
      await add("Cheddar Cheese Slices");
      const recipes = await list({ pantryId });
      const have = (title: string) =>
        recipes.find((r) => r.title === title)?.haveCount;
      expect(have("Test Oatmeal")).toBe(1);
      expect(have("Test Pasta")).toBe(1);
    });

    it("searches titles, and pages", async () => {
      expect(
        (await list({ search: "pasta TEST" })).map((r) => r.title),
      ).toEqual(["Test Pasta"]);
      expect(await list({ search: "%" })).toEqual([]);
      expect(await list({ search: "Pickles" })).toEqual([]);
      const res = await http()
        .get("/recipes")
        .query({ page: 2, pageSize: 3 })
        .set(user.auth)
        .expect(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.meta).toMatchObject({ totalItems: 4, totalPages: 2 });
    });

    it("shows a recipe with what the pantry has, and its credit", async () => {
      await add("Whole Milk");
      const id = await find("Pancakes");
      const res = await http()
        .get(`/recipes/${id}`)
        .query({ pantryId })
        .set(member.auth)
        .expect(200);
      expect(res.body.data).toMatchObject({
        title: "Test Pancakes",
        description: "Test Pancakes is a test dish.",
        servings: "4",
        time: "30 minutes",
        haveCount: 1,
        temperatures: ["EGGS"],
        myStars: null,
        reported: false,
        source: {
          url: "https://en.wikibooks.org/wiki/Cookbook:Test_Pancakes",
          license: "CC BY-SA 4.0",
          licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
        },
      });
      const { lines } = (
        res.body as {
          data: { lines: { kind: string; text: string; have: boolean }[] };
        }
      ).data;
      expect(lines.map((l) => [l.kind, l.have])).toEqual([
        ["INGREDIENT", false],
        ["INGREDIENT", false],
        ["INGREDIENT", true],
        ["INGREDIENT", false],
        ["OPTIONAL_INGREDIENT", false],
        ["STEP", null],
        ["STEP", null],
        ["STEP", null],
        ["WARNING", null],
      ]);
    });

    it("is only for members of the pantry, and needs a login", async () => {
      const id = await find("Pancakes");
      await http()
        .get("/recipes")
        .query({ pantryId })
        .set(outsider.auth)
        .expect(404);
      await http()
        .get(`/recipes/${id}`)
        .query({ pantryId })
        .set(outsider.auth)
        .expect(404);
      await http()
        .post(`/pantries/${pantryId}/recipes/${id}/groceries`)
        .set(outsider.auth)
        .expect(404);
      await http().get("/recipes").expect(401);
      await http().get(`/recipes/${randomUUID()}`).set(user.auth).expect(404);
      await http().get("/recipes/nope").set(user.auth).expect(400);
      const held = await ctx.prisma.recipe.findFirstOrThrow({
        where: { title: "Test Pickles" },
      });
      await http().get(`/recipes/${held.recipeId}`).set(user.auth).expect(404);
      await rate(held.recipeId, 5).expect(404);
    });
  });

  describe("recommendations", () => {
    interface Recommended extends Recipe {
      uses: string[];
      missing: string[];
    }
    const recommended = async (as = user, query: object = {}) => {
      const res = await http()
        .get(`/pantries/${pantryId}/recipes/recommended`)
        .query(query)
        .set(as.auth)
        .expect(200);
      return (res.body as { data: Recommended[] }).data;
    };

    it("says what each uses and is missing, closest first", async () => {
      await add("Whole Milk");
      await add("Large Eggs");
      await add("Rolled Oats", "0"); // used up
      const [first, ...others] = await recommended(member);
      expect(first).toMatchObject({
        title: "Test Pancakes",
        haveCount: 2,
        requiredCount: 3,
        missing: ["Flour"],
        rating: { average: null, count: 0 },
        servings: "4",
        time: "30 minutes",
      });
      expect([...first.uses].sort()).toEqual(["Egg", "Milk"]);
      // The same counts as the list of all recipes.
      const all = await list({ pantryId });
      for (const pick of [first, ...others]) {
        const same = all.find((r) => r.recipeId === pick.recipeId);
        expect(same).toMatchObject({
          haveCount: pick.haveCount,
          requiredCount: pick.requiredCount,
        });
        expect(pick.haveCount).toBeGreaterThan(0);
      }
      expect(await recommended(user, { limit: 1 })).toEqual([first]);
    });

    it("can leave out recipes that need shopping", async () => {
      await add("Whole Milk");
      await add("Large Eggs");
      expect(await recommended()).not.toEqual([]);
      expect(await recommended(user, { haveAll: true })).toEqual([]);
      await add("All-Purpose Flour");
      const picks = await recommended(user, { haveAll: true });
      expect(picks.map((r) => [r.title, r.missing])).toEqual([
        ["Test Pancakes", []],
      ]);
    });

    it("has none for a pantry that's empty or has nothing it knows", async () => {
      expect(await recommended()).toEqual([]);
      await add("Dish Soap");
      expect(await recommended()).toEqual([]);
    });

    it("leaves out held and hidden recipes, and ones the user disliked or reported", async () => {
      await add("Whole Milk");
      await add("Large Eggs");
      await add("All-Purpose Flour");
      const pancakes = await find("Pancakes");
      const titles = async (as = user) =>
        (await recommended(as)).map((r) => r.title);
      const held = await ctx.prisma.recipe.findMany({
        where: { status: "HELD" },
      });
      for (const { title } of held) {
        expect(await titles()).not.toContain(title);
      }
      expect(await titles()).toContain("Test Pancakes");

      await rate(pancakes, 2).expect(200);
      expect(await titles()).not.toContain("Test Pancakes");
      expect(await titles(member)).toContain("Test Pancakes");
      await rate(pancakes, 5).expect(200);
      expect(await titles()).toContain("Test Pancakes");

      await report(pancakes, "WRONG").expect(204);
      expect(await titles()).not.toContain("Test Pancakes");
      expect(await titles(member)).toContain("Test Pancakes");

      await ctx.prisma.recipe.update({
        where: { recipeId: pancakes },
        data: { status: "HIDDEN" },
      });
      expect(await titles(member)).not.toContain("Test Pancakes");
    });

    it("is only for members, and checks the limit", async () => {
      const path = `/pantries/${pantryId}/recipes/recommended`;
      await http().get(path).expect(401);
      await http().get(path).set(outsider.auth).expect(404);
      for (const limit of ["0", "25", "x"]) {
        await http().get(path).query({ limit }).set(user.auth).expect(400);
      }
      await http()
        .get("/pantries/nope/recipes/recommended")
        .set(user.auth)
        .expect(400);
    });
  });

  describe("ratings", () => {
    it("shows the average from the first rating, one per user", async () => {
      const id = await find("Pasta");
      const first = await rate(id, 4).expect(200);
      expect(first.body.data).toEqual({ average: 4, count: 1 });
      await rate(id, 3, member).expect(200);
      const changed = await rate(id, 5).expect(200);
      expect(changed.body.data).toEqual({ average: 4, count: 2 });
      const res = await http().get(`/recipes/${id}`).set(user.auth).expect(200);
      expect(res.body.data).toMatchObject({ myStars: 5 });
      // Best rated first, unrated in the middle.
      await rate(await find("Oatmeal"), 1).expect(200);
      const titles = (await list()).map((r) => r.title);
      expect(titles[0]).toBe("Test Pasta");
      expect(titles.at(-1)).toBe("Test Oatmeal");
      const removed = await http()
        .delete(`/recipes/${id}/rating`)
        .set(user.auth)
        .expect(200);
      expect(removed.body.data).toEqual({ average: 3, count: 1 });
    });

    it("only takes 1 to 5 whole stars", async () => {
      const id = await find("Pasta");
      for (const stars of [0, 6, 2.5, "5", null, undefined]) {
        await rate(id, stars).expect(400);
      }
    });

    it("hides a recipe three people rate below 2, but not one person", async () => {
      const id = await find("Pasta");
      await rate(id, 1).expect(200);
      await rate(id, 1, member).expect(200);
      expect(await status(id)).toBe("PUBLISHED");
      await rate(id, 2, outsider).expect(200);
      expect(await status(id)).toBe("HIDDEN");
    });

    it("goes with the user", async () => {
      const id = await find("Pasta");
      await rate(id, 4).expect(200);
      await ctx.prisma.user.delete({ where: { userId: user.userId } });
      expect(await ctx.prisma.recipeRating.count()).toBe(0);
    });
  });

  describe("reports and review", () => {
    it("hides a recipe at the first safety or copyright report", async () => {
      for (const [title, reason] of [
        ["Pasta", "SAFETY"],
        ["Oatmeal", "COPYRIGHT"],
      ] as const) {
        const id = await find(title);
        await report(id, reason).expect(204);
        expect(await status(id)).toBe("HIDDEN");
        await http().get(`/recipes/${id}`).set(user.auth).expect(404);
      }
    });

    it("hides one at the third report of another kind", async () => {
      const id = await find("Pasta");
      await report(id, "WRONG").expect(204);
      await report(id, "OTHER").expect(204); // the same person
      await report(id, "WRONG", member).expect(204);
      expect(await status(id)).toBe("PUBLISHED");
      await report(id, "OTHER", outsider).expect(204);
      expect(await status(id)).toBe("HIDDEN");
      await report(id, "nonsense").expect(400);
    });

    it("lets admins approve and remove, and needs an admin", async () => {
      const admin = await adminAuth();
      const id = await find("Pasta");
      for (const [method, path] of [
        ["get", "/admin/recipes"],
        ["get", "/admin/recipes/counts"],
        ["post", `/admin/recipes/${id}/approve`],
        ["post", `/admin/recipes/${id}/remove`],
      ] as const) {
        await http()[method](path).expect(401);
        await http()[method](path).set(user.auth).expect(401);
      }
      await report(id, "SAFETY").expect(204);
      const hidden = await http()
        .get("/admin/recipes")
        .query({ status: "HIDDEN" })
        .set(admin)
        .expect(200);
      expect(hidden.body.data).toMatchObject([
        { recipeId: id, reports: [{ reason: "SAFETY" }], reviewed: false },
      ]);
      await http().post(`/admin/recipes/${id}/approve`).set(admin).expect(200);
      expect(await status(id)).toBe("PUBLISHED");
      // Approved: one report isn't enough any more, three are.
      await report(id, "SAFETY").expect(204);
      expect(await status(id)).toBe("PUBLISHED");
      await report(id, "SAFETY", member).expect(204);
      await report(id, "WRONG", outsider).expect(204);
      expect(await status(id)).toBe("HIDDEN");

      await http().post(`/admin/recipes/${id}/remove`).set(admin).expect(200);
      expect(await status(id)).toBe("REMOVED");
      await http()
        .post(`/admin/recipes/${randomUUID()}/remove`)
        .set(admin)
        .expect(404);
      const counts = await http()
        .get("/admin/recipes/counts")
        .set(admin)
        .expect(200);
      expect(counts.body.data).toEqual({
        published: 3,
        reviewed: 0,
        awaitingApproval: 1,
        held: 2,
        hidden: 0,
        removed: 1,
      });
    });

    it("lets admins publish a held recipe, until its page changes", async () => {
      const admin = await adminAuth();
      const held = await http()
        .get("/admin/recipes")
        .query({ status: "HELD", search: "pick" })
        .set(admin)
        .expect(200);
      const [recipe] = (
        held.body as {
          data: { recipeId: string; issues: { code: string }[] }[];
        }
      ).data;
      expect(recipe?.issues.map((i) => i.code)).toContain("PRESERVING");
      const id = recipe.recipeId;
      await http().post(`/admin/recipes/${id}/approve`).set(admin).expect(200);
      await loadRecipes(ctx.prisma, pages);
      expect(await status(id)).toBe("PUBLISHED");
      await loadRecipes(
        ctx.prisma,
        pages.map((p) =>
          p.title === "Test Pickles" ? { ...p, revisionId: 7777 } : p,
        ),
      );
      expect(await status(id)).toBe("HELD");
    });

    it("holds meat and fish until an admin approves them", async () => {
      const admin = await adminAuth();
      const titles = async (status: string) => {
        const res = await http()
          .get("/admin/recipes")
          .query({ status })
          .set(admin)
          .expect(200);
        return (res.body as { data: Recipe[] }).data.map((r) => r.title);
      };
      expect(await list({ search: "chicken" })).toEqual([]);
      expect(await titles("REVIEW")).toEqual(["Test Roast Chicken"]);
      // Held for other reasons: not in the same queue.
      expect(await titles("HELD")).toEqual(["Test Mystery", "Test Pickles"]);
      const { recipeId } = await ctx.prisma.recipe.findFirstOrThrow({
        where: { title: "Test Roast Chicken" },
      });
      await http()
        .post(`/admin/recipes/${recipeId}/approve`)
        .set(admin)
        .expect(200);
      expect(await titles("REVIEW")).toEqual([]);
      await loadRecipes(ctx.prisma, pages);
      expect((await list({ search: "chicken" })).map((r) => r.title)).toEqual([
        "Test Roast Chicken",
      ]);
      // A new version of the page needs approval again.
      await loadRecipes(
        ctx.prisma,
        pages.map((p) =>
          p.title === "Test Roast Chicken" ? { ...p, revisionId: 8888 } : p,
        ),
      );
      expect(await list({ search: "chicken" })).toEqual([]);
      expect(await titles("REVIEW")).toEqual(["Test Roast Chicken"]);
    });

    it("samples published recipes nobody has reviewed", async () => {
      const admin = await adminAuth();
      const sample = async () => {
        const res = await http()
          .get("/admin/recipes")
          .query({ status: "SAMPLE", pageSize: 3 })
          .set(admin)
          .expect(200);
        return (res.body as { data: Recipe[] }).data.map((r) => r.recipeId);
      };
      const first = await sample();
      expect(first).toHaveLength(3);
      expect(await sample()).toEqual(first);
      await http()
        .post(`/admin/recipes/${first[0]}/approve`)
        .set(admin)
        .expect(200);
      expect(await sample()).not.toContain(first[0]);
      await http()
        .get("/admin/recipes")
        .query({ status: "NOPE" })
        .set(admin)
        .expect(400);
    });
  });

  describe("grocery list", () => {
    const groceries = async (as = user) => {
      const res = await http()
        .get("/grocery-ingredients")
        .set(as.auth)
        .expect(200);
      return (
        res.body as {
          data: {
            ingredientId: string;
            ingredientName: string;
            checked: boolean;
          }[];
        }
      ).data;
    };
    const addMissing = (id: string) =>
      http()
        .post(`/pantries/${pantryId}/recipes/${id}/groceries`)
        .set(member.auth);

    it("gets what's missing, shared with the pantry", async () => {
      await add("Whole Milk");
      const res = await addMissing(await find("Pancakes")).expect(200);
      // Not the milk, the salt (a staple) or the butter (optional).
      expect(res.body.data).toEqual({ added: ["Flour", "Egg"] });
      const names = (await groceries()).map((g) => g.ingredientName);
      expect(names).toEqual(["Egg", "Flour"]);
      expect(await groceries(outsider)).toEqual([]);
      await addMissing(await find("Pancakes")).expect(200);
      expect(await groceries()).toHaveLength(2);
      // The pantry's removed foods are a separate list.
      const items = await http()
        .get("/grocery-items")
        .set(user.auth)
        .expect(200);
      expect(items.body.data).toEqual([]);
    });

    it("comes off when a matching food is added", async () => {
      await addMissing(await find("Pancakes")).expect(200);
      await add("Large Eggs");
      const { foodId } = await createUserFood(
        ctx.prisma,
        user.userId,
        "All-Purpose Flour",
      );
      await http()
        .post(`/pantries/${pantryId}/foods/bulk`)
        .set(user.auth)
        .send({ items: [{ foodId, quantity: "1" }] })
        .expect(200);
      expect((await groceries()).map((g) => g.ingredientName)).toEqual([
        "Milk",
      ]);
      await http()
        .post(`/pantries/${pantryId}/foods`)
        .set(user.auth)
        .send({ foodId: FOODS.milk.foodId, quantity: "1" })
        .expect(201);
      expect(await groceries()).toEqual([]);
    });

    it("ticks off, removes one and removes all", async () => {
      await addMissing(await find("Pancakes")).expect(200);
      const [egg] = await groceries();
      const path = `/pantries/${pantryId}/grocery-ingredients/${egg.ingredientId}`;
      await http()
        .patch(path)
        .set(member.auth)
        .send({ checked: true })
        .expect(200);
      expect((await groceries())[0]?.checked).toBe(true);
      await http()
        .patch(path)
        .set(outsider.auth)
        .send({ checked: true })
        .expect(404);
      await http().delete(path).set(outsider.auth).expect(404);
      await http().delete(path).set(user.auth).expect(204);
      await http().delete(path).set(user.auth).expect(404);
      await http()
        .patch(path)
        .set(user.auth)
        .send({ checked: true })
        .expect(404);
      await http()
        .delete(`/pantries/${pantryId}/grocery-items`)
        .set(user.auth)
        .expect(204);
      expect(await groceries()).toEqual([]);
    });
  });
});
