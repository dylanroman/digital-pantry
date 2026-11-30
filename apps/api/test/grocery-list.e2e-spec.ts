import { randomUUID } from "node:crypto";

import { FOODS } from "../prisma/seed-data.js";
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

interface Item {
  pantryId: string;
  pantryName: string;
  foodId: string;
  checked: boolean;
  food: { foodName: string };
}

describe("Grocery list (e2e)", () => {
  let ctx: TestContext;
  let owner: RegisteredUser;
  let member: RegisteredUser;
  let outsider: RegisteredUser;
  let pantryId: string;

  const oats = FOODS.oats.foodId;

  const add = (foodId: string, quantity = "2", pantry = pantryId) =>
    ctx
      .http()
      .post(`/pantries/${pantry}/foods`)
      .set(owner.auth)
      .send({ foodId, quantity })
      .expect(201);
  const take = (foodId: string, pantry = pantryId) =>
    ctx
      .http()
      .delete(`/pantries/${pantry}/foods/${foodId}`)
      .set(owner.auth)
      .expect(204);
  const addAndTake = async (foodId: string, pantry = pantryId) => {
    await add(foodId, "2", pantry);
    await take(foodId, pantry);
  };
  const list = async (user: RegisteredUser) => {
    const res = await ctx
      .http()
      .get("/grocery-items")
      .set(user.auth)
      .expect(200);
    return (res.body as { data: Item[] }).data;
  };
  const path = (foodId = oats) =>
    `/pantries/${pantryId}/grocery-items/${foodId}`;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    owner = await registerUser(ctx);
    member = await registerUser(ctx);
    outsider = await registerUser(ctx);
    pantryId = await createPantry(ctx, owner, "Home");
    await addMember(ctx, owner, member, pantryId);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("lists removed foods for every member, and nobody else", async () => {
    await add(oats);
    expect(await list(owner)).toEqual([]);
    await take(oats);
    const expected = [
      {
        pantryId,
        pantryName: "Home",
        foodId: oats,
        checked: false,
        food: expect.objectContaining({ foodName: "Rolled Oats" }),
      },
    ];
    expect(await list(owner)).toEqual(expected);
    expect(await list(member)).toEqual(expected);
    expect(await list(outsider)).toEqual([]);
  });

  it("lists foods that were used up, but not partly used ones", async () => {
    await add(oats, "2");
    const consume = (amount: string) =>
      ctx
        .http()
        .post(`/pantries/${pantryId}/foods/${oats}/consume`)
        .set(member.auth)
        .send({ amount })
        .expect(200);
    await consume("1.5");
    expect(await list(owner)).toEqual([]);
    await consume("0.5");
    expect(await list(owner)).toHaveLength(1);
  });

  it("doesn't list anything when removing fails", async () => {
    await ctx
      .http()
      .delete(`/pantries/${pantryId}/foods/${oats}`)
      .set(owner.auth)
      .expect(404);
    expect(await list(owner)).toEqual([]);
  });

  it("takes foods off the list when they're back in the pantry", async () => {
    const other = await createPantry(ctx, owner, "Cabin");
    const { foodId: milk } = await createUserFood(ctx.prisma, owner.userId);
    await addAndTake(oats);
    await addAndTake(milk);
    await addAndTake(oats, other);

    await add(oats);
    expect((await list(owner)).map((i) => [i.pantryName, i.foodId])).toEqual([
      ["Cabin", oats],
      ["Home", milk],
    ]);
    await ctx
      .http()
      .post(`/pantries/${pantryId}/foods/bulk`)
      .set(owner.auth)
      .send({ items: [{ foodId: milk, quantity: "1" }] })
      .expect(200);
    expect((await list(owner)).map((i) => i.pantryName)).toEqual(["Cabin"]);
  });

  it("ticks items off and unticks them, for everyone", async () => {
    await addAndTake(oats);
    const check = (checked: unknown) =>
      ctx.http().patch(path()).set(member.auth).send({ checked });
    const res = await check(true).expect(200);
    expect(res.body).toMatchObject({ data: { foodId: oats, checked: true } });
    expect((await list(owner))[0]?.checked).toBe(true);
    await check(false).expect(200);
    expect((await list(owner))[0]?.checked).toBe(false);
    await check("yes").expect(400);
    await check(undefined).expect(400);

    // Running out again unticks it.
    await check(true).expect(200);
    await addAndTake(oats);
    expect((await list(owner))[0]?.checked).toBe(false);
  });

  it("takes one item off, without touching the pantry", async () => {
    const { foodId: milk } = await createUserFood(ctx.prisma, owner.userId);
    await addAndTake(oats);
    await addAndTake(milk);
    await ctx.http().delete(path()).set(member.auth).expect(204);
    expect((await list(owner)).map((i) => i.foodId)).toEqual([milk]);
    await ctx.http().delete(path()).set(member.auth).expect(404);
    await ctx
      .http()
      .patch(path())
      .set(member.auth)
      .send({ checked: true })
      .expect(404);
  });

  it("empties one pantry's list", async () => {
    const other = await createPantry(ctx, owner, "Cabin");
    await addAndTake(oats);
    await addAndTake(oats, other);
    const url = `/pantries/${pantryId}/grocery-items`;
    await ctx.http().delete(url).set(member.auth).expect(204);
    expect((await list(owner)).map((i) => i.pantryName)).toEqual(["Cabin"]);
    await ctx.http().delete(url).set(member.auth).expect(204);
  });

  it("hides other people's lists and needs a login", async () => {
    await addAndTake(oats);
    const url = `/pantries/${pantryId}/grocery-items`;
    const { auth } = outsider;
    await ctx
      .http()
      .patch(path())
      .set(auth)
      .send({ checked: true })
      .expect(404);
    await ctx.http().delete(path()).set(auth).expect(404);
    await ctx.http().delete(url).set(auth).expect(404);
    await ctx.http().get("/grocery-items").expect(401);
    await ctx.http().delete(url).expect(401);
    await ctx.http().delete(path("not-a-uuid")).set(owner.auth).expect(400);
    await ctx.http().delete(path(randomUUID())).set(owner.auth).expect(404);
    expect(await list(owner)).toHaveLength(1);
  });

  it("goes with the pantry, and a custom food that's deleted", async () => {
    const { foodId: milk } = await createUserFood(ctx.prisma, owner.userId);
    await addAndTake(oats);
    await addAndTake(milk);
    await ctx.http().delete(`/foods/${milk}`).set(owner.auth).expect(204);
    expect((await list(owner)).map((i) => i.foodId)).toEqual([oats]);
    await ctx
      .http()
      .delete(`/pantries/${pantryId}`)
      .set(owner.auth)
      .expect(204);
    expect(await list(owner)).toEqual([]);
  });
});
