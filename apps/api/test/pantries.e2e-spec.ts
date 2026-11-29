import { randomUUID } from "node:crypto";

import {
  addMember,
  createPantry,
  createTestApp,
  registerUser,
  RegisteredUser,
  resetDatabase,
  TestContext,
} from "./utils/test-app.js";

describe("Pantries (e2e)", () => {
  let ctx: TestContext;
  let owner: RegisteredUser;
  let member: RegisteredUser;
  let outsider: RegisteredUser;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    owner = await registerUser(ctx, { firstName: "Owner" });
    member = await registerUser(ctx, { firstName: "Member" });
    outsider = await registerUser(ctx, { firstName: "Outsider" });
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("POST /pantries creates a pantry and makes the owner a member (transaction)", async () => {
    const res = await ctx
      .http()
      .post("/pantries")
      .set(owner.auth)
      .send({ pantryName: "  Home Kitchen  " })
      .expect(201);

    expect(res.body.data).toEqual({
      pantryId: expect.any(String),
      pantryName: "Home Kitchen",
      ownerId: owner.userId,
      role: "OWNER",
      memberCount: 1,
      foodCount: 0,
    });
    const membership = await ctx.prisma.pantryMember.findUnique({
      where: {
        userId_pantryId: {
          userId: owner.userId,
          pantryId: res.body.data.pantryId,
        },
      },
    });
    expect(membership).not.toBeNull();
  });

  it("validates the pantry name", async () => {
    await ctx.http().post("/pantries").set(owner.auth).send({}).expect(400);
    await ctx
      .http()
      .post("/pantries")
      .set(owner.auth)
      .send({ pantryName: "   " })
      .expect(400);
    await ctx
      .http()
      .post("/pantries")
      .set(owner.auth)
      .send({ pantryName: "x".repeat(101) })
      .expect(400);
    await ctx
      .http()
      .post("/pantries")
      .set(owner.auth)
      .send({ pantryName: "Ok", ownerId: outsider.userId })
      .expect(400);
  });

  it("GET /pantries lists only accessible pantries with pagination, search, and role filters", async () => {
    const names = ["Alpha", "Bravo", "Charlie"];
    for (const name of names) await createPantry(ctx, owner, name);
    const shared = await createPantry(ctx, member, "Delta Shared");
    await addMember(ctx, member, owner, shared);
    await createPantry(ctx, outsider, "Echo Private");

    const page1 = await ctx
      .http()
      .get("/pantries?page=1&pageSize=2")
      .set(owner.auth)
      .expect(200);
    expect(page1.body.meta).toEqual({
      page: 1,
      pageSize: 2,
      totalItems: 4,
      totalPages: 2,
    });
    expect(
      page1.body.data.map((p: { pantryName: string }) => p.pantryName),
    ).toEqual(["Alpha", "Bravo"]);

    const page2 = await ctx
      .http()
      .get("/pantries?page=2&pageSize=2")
      .set(owner.auth)
      .expect(200);
    expect(
      page2.body.data.map((p: { pantryName: string }) => p.pantryName),
    ).toEqual(["Charlie", "Delta Shared"]);

    const desc = await ctx
      .http()
      .get("/pantries?sortOrder=desc")
      .set(owner.auth)
      .expect(200);
    expect(desc.body.data[0].pantryName).toBe("Delta Shared");

    const search = await ctx
      .http()
      .get("/pantries?search=shAReD")
      .set(owner.auth)
      .expect(200);
    expect(search.body.data).toHaveLength(1);
    expect(search.body.data[0]).toMatchObject({
      role: "MEMBER",
      memberCount: 2,
    });

    const owned = await ctx
      .http()
      .get("/pantries?role=OWNER")
      .set(owner.auth)
      .expect(200);
    expect(owned.body.meta.totalItems).toBe(3);
    const memberOf = await ctx
      .http()
      .get("/pantries?role=MEMBER")
      .set(owner.auth)
      .expect(200);
    expect(memberOf.body.meta.totalItems).toBe(1);
  });

  it("rejects invalid pagination and unknown query parameters", async () => {
    for (const qs of [
      "page=0",
      "pageSize=101",
      "page=abc",
      "sortOrder=sideways",
      "role=ADMIN",
      "foo=bar",
    ]) {
      const res = await ctx
        .http()
        .get(`/pantries?${qs}`)
        .set(owner.auth)
        .expect(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    }
  });

  it("GET /pantries/:id is allowed for owner and members, 404 for everyone else", async () => {
    const pantryId = await createPantry(ctx, owner);
    await addMember(ctx, owner, member, pantryId);

    await ctx.http().get(`/pantries/${pantryId}`).set(owner.auth).expect(200);
    const asMember = await ctx
      .http()
      .get(`/pantries/${pantryId}`)
      .set(member.auth)
      .expect(200);
    expect(asMember.body.data.role).toBe("MEMBER");

    const asOutsider = await ctx
      .http()
      .get(`/pantries/${pantryId}`)
      .set(outsider.auth)
      .expect(404);
    expect(asOutsider.body.error.message).toBe("Pantry not found");
    // Indistinguishable from a pantry that does not exist.
    const missing = await ctx
      .http()
      .get(`/pantries/${randomUUID()}`)
      .set(outsider.auth)
      .expect(404);
    expect(missing.body.error.message).toBe(asOutsider.body.error.message);
  });

  it("rejects a malformed pantry id with 400", async () => {
    const res = await ctx
      .http()
      .get("/pantries/not-a-uuid")
      .set(owner.auth)
      .expect(400);
    expect(res.body.error.details[0]).toEqual({
      field: "pantryId",
      messages: ["pantryId must be a valid UUID"],
    });
  });

  it("PATCH /pantries/:id: owner 200, member 403, outsider 404", async () => {
    const pantryId = await createPantry(ctx, owner);
    await addMember(ctx, owner, member, pantryId);

    const ok = await ctx
      .http()
      .patch(`/pantries/${pantryId}`)
      .set(owner.auth)
      .send({ pantryName: "Renamed" })
      .expect(200);
    expect(ok.body.data.pantryName).toBe("Renamed");

    const forbidden = await ctx
      .http()
      .patch(`/pantries/${pantryId}`)
      .set(member.auth)
      .send({ pantryName: "Hijacked" })
      .expect(403);
    expect(forbidden.body.error.code).toBe("FORBIDDEN");

    await ctx
      .http()
      .patch(`/pantries/${pantryId}`)
      .set(outsider.auth)
      .send({ pantryName: "Hijacked" })
      .expect(404);
  });

  it("DELETE /pantries/:id cascades to members, invites, and foods", async () => {
    const pantryId = await createPantry(ctx, owner);
    await addMember(ctx, owner, member, pantryId);
    await ctx
      .http()
      .post(`/pantries/${pantryId}/invites`)
      .set(owner.auth)
      .send({ email: outsider.email })
      .expect(201);
    const food = await ctx.prisma.food.findFirstOrThrow();
    await ctx
      .http()
      .post(`/pantries/${pantryId}/foods`)
      .set(owner.auth)
      .send({ foodId: food.foodId, quantity: 1 })
      .expect(201);

    await ctx
      .http()
      .delete(`/pantries/${pantryId}`)
      .set(member.auth)
      .expect(403);
    await ctx
      .http()
      .delete(`/pantries/${pantryId}`)
      .set(outsider.auth)
      .expect(404);
    const res = await ctx
      .http()
      .delete(`/pantries/${pantryId}`)
      .set(owner.auth)
      .expect(204);
    expect(res.text).toBe("");

    expect(await ctx.prisma.pantry.count({ where: { pantryId } })).toBe(0);
    expect(await ctx.prisma.pantryMember.count({ where: { pantryId } })).toBe(
      0,
    );
    expect(await ctx.prisma.pantryInvite.count({ where: { pantryId } })).toBe(
      0,
    );
    expect(await ctx.prisma.pantryFood.count({ where: { pantryId } })).toBe(0);
    // The catalog food itself is untouched.
    expect(
      await ctx.prisma.food.count({ where: { foodId: food.foodId } }),
    ).toBe(1);
  });

  it("requires authentication", async () => {
    await ctx.http().get("/pantries").expect(401);
    await ctx.http().post("/pantries").send({ pantryName: "x" }).expect(401);
  });
});
