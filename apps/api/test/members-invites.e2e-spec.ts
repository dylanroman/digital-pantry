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

describe("Pantry members & invites (e2e)", () => {
  let ctx: TestContext;
  let owner: RegisteredUser;
  let invitee: RegisteredUser;
  let other: RegisteredUser;
  let pantryId: string;

  const invite = (user: RegisteredUser, email: string, id = pantryId) =>
    ctx.http().post(`/pantries/${id}/invites`).set(user.auth).send({ email });
  const respond = (
    user: RegisteredUser,
    status: string,
    userId = user.userId,
  ) =>
    ctx
      .http()
      .patch(`/invites/${pantryId}/${userId}`)
      .set(user.auth)
      .send({ status });

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    owner = await registerUser(ctx, { firstName: "Olivia", lastName: "Owner" });
    invitee = await registerUser(ctx, {
      firstName: "Ian",
      lastName: "Invitee",
    });
    other = await registerUser(ctx, { firstName: "Oscar", lastName: "Other" });
    pantryId = await createPantry(ctx, owner, "Shared Pantry");
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe("invites", () => {
    it("owner invites by email (case-insensitive) and the invitee sees it", async () => {
      const res = await invite(owner, invitee.email.toUpperCase()).expect(201);
      expect(res.body.data).toEqual({
        pantryId,
        pantryName: "Shared Pantry",
        userId: invitee.userId,
        status: "PENDING",
        invitee: {
          userId: invitee.userId,
          firstName: "Ian",
          lastName: "Invitee",
        },
        invitedBy: {
          userId: owner.userId,
          firstName: "Olivia",
          lastName: "Owner",
        },
      });
      expect(JSON.stringify(res.body)).not.toContain(invitee.email);

      const mine = await ctx
        .http()
        .get("/invites")
        .set(invitee.auth)
        .expect(200);
      expect(mine.body.meta.totalItems).toBe(1);
      expect(mine.body.data[0].pantryId).toBe(pantryId);

      const sent = await ctx
        .http()
        .get(`/pantries/${pantryId}/invites`)
        .set(owner.auth)
        .expect(200);
      expect(sent.body.data).toHaveLength(1);

      // Other users don't see someone else's invites.
      const theirs = await ctx
        .http()
        .get("/invites")
        .set(other.auth)
        .expect(200);
      expect(theirs.body.data).toHaveLength(0);
    });

    it("rejects duplicates, existing members, self-invites, and unknown emails", async () => {
      await invite(owner, invitee.email).expect(201);
      const dup = await invite(owner, invitee.email).expect(409);
      expect(dup.body.error.message).toMatch(/pending invite/);

      await invite(owner, owner.email).expect(409);
      await invite(owner, "nobody@example.com").expect(404);
      await invite(owner, "not-an-email").expect(400);
    });

    it("only the owner can invite or view sent invites", async () => {
      await addMember(ctx, owner, invitee, pantryId);
      await invite(invitee, other.email).expect(403);
      await ctx
        .http()
        .get(`/pantries/${pantryId}/invites`)
        .set(invitee.auth)
        .expect(403);
      await invite(other, invitee.email).expect(404);
    });

    it("accepting creates the membership; the invite can't be answered twice", async () => {
      await invite(owner, invitee.email).expect(201);
      const res = await respond(invitee, "ACCEPTED").expect(200);
      expect(res.body.data.status).toBe("ACCEPTED");

      await ctx
        .http()
        .get(`/pantries/${pantryId}`)
        .set(invitee.auth)
        .expect(200);
      const again = await respond(invitee, "DECLINED").expect(409);
      expect(again.body.error.message).toMatch(/accepted/);
    });

    it("declining does not create a membership", async () => {
      await invite(owner, invitee.email).expect(201);
      await respond(invitee, "DECLINED").expect(200);
      await ctx
        .http()
        .get(`/pantries/${pantryId}`)
        .set(invitee.auth)
        .expect(404);
      const filtered = await ctx
        .http()
        .get("/invites?status=DECLINED")
        .set(invitee.auth)
        .expect(200);
      expect(filtered.body.data).toHaveLength(1);
    });

    it("only the invited user can respond; others get 404", async () => {
      await invite(owner, invitee.email).expect(201);
      await respond(other, "ACCEPTED", invitee.userId).expect(404);
      await respond(owner, "ACCEPTED", invitee.userId).expect(404);
      await respond(other, "ACCEPTED").expect(404);
    });

    it("validates the response status", async () => {
      await invite(owner, invitee.email).expect(201);
      for (const status of ["PENDING", "REVOKED", "yes", undefined]) {
        const res = await respond(invitee, status as string).expect(400);
        expect(res.body.error.code).toBe("VALIDATION_ERROR");
      }
      await ctx
        .http()
        .get("/invites?status=MAYBE")
        .set(invitee.auth)
        .expect(400);
    });

    it("owner can revoke a pending invite; revoked invites can't be accepted", async () => {
      await invite(owner, invitee.email).expect(201);
      await ctx
        .http()
        .delete(`/pantries/${pantryId}/invites/${invitee.userId}`)
        .set(invitee.auth)
        .expect(404);
      await ctx
        .http()
        .delete(`/pantries/${pantryId}/invites/${invitee.userId}`)
        .set(owner.auth)
        .expect(204);

      const row = await ctx.prisma.pantryInvite.findUniqueOrThrow({
        where: { userId_pantryId: { userId: invitee.userId, pantryId } },
      });
      expect(row.status).toBe("REVOKED");
      await respond(invitee, "ACCEPTED").expect(409);
      await ctx
        .http()
        .delete(`/pantries/${pantryId}/invites/${invitee.userId}`)
        .set(owner.auth)
        .expect(409);
      await ctx
        .http()
        .delete(`/pantries/${pantryId}/invites/${randomUUID()}`)
        .set(owner.auth)
        .expect(404);
    });

    it("composite key: re-inviting reuses the single (user_id, pantry_id) row", async () => {
      await invite(owner, invitee.email).expect(201);
      await respond(invitee, "DECLINED").expect(200);
      const again = await invite(owner, invitee.email).expect(201);
      expect(again.body.data.status).toBe("PENDING");
      expect(
        await ctx.prisma.pantryInvite.count({
          where: { userId: invitee.userId, pantryId },
        }),
      ).toBe(1);
    });
  });

  describe("members", () => {
    beforeEach(async () => {
      await addMember(ctx, owner, invitee, pantryId);
    });

    it("any member can list members (no emails)", async () => {
      const res = await ctx
        .http()
        .get(`/pantries/${pantryId}/members`)
        .set(invitee.auth)
        .expect(200);
      expect(res.body.meta.totalItems).toBe(2);
      expect(res.body.data).toEqual([
        {
          userId: invitee.userId,
          pantryId,
          firstName: "Ian",
          lastName: "Invitee",
          role: "MEMBER",
        },
        {
          userId: owner.userId,
          pantryId,
          firstName: "Olivia",
          lastName: "Owner",
          role: "OWNER",
        },
      ]);
      await ctx
        .http()
        .get(`/pantries/${pantryId}/members`)
        .set(other.auth)
        .expect(404);
    });

    it("owner can remove a member, who then loses access", async () => {
      await ctx
        .http()
        .delete(`/pantries/${pantryId}/members/${invitee.userId}`)
        .set(owner.auth)
        .expect(204);
      await ctx
        .http()
        .get(`/pantries/${pantryId}`)
        .set(invitee.auth)
        .expect(404);
      await ctx
        .http()
        .delete(`/pantries/${pantryId}/members/${invitee.userId}`)
        .set(owner.auth)
        .expect(404);
    });

    it("a member can leave but cannot remove others", async () => {
      await addMember(ctx, owner, other, pantryId);
      await ctx
        .http()
        .delete(`/pantries/${pantryId}/members/${other.userId}`)
        .set(invitee.auth)
        .expect(403);
      await ctx
        .http()
        .delete(`/pantries/${pantryId}/members/${invitee.userId}`)
        .set(invitee.auth)
        .expect(204);
      await ctx
        .http()
        .get(`/pantries/${pantryId}`)
        .set(invitee.auth)
        .expect(404);
    });

    it("the owner cannot be removed", async () => {
      const res = await ctx
        .http()
        .delete(`/pantries/${pantryId}/members/${owner.userId}`)
        .set(owner.auth)
        .expect(409);
      expect(res.body.error.message).toMatch(/owner cannot be removed/);
      await ctx
        .http()
        .delete(`/pantries/${pantryId}/members/${owner.userId}`)
        .set(invitee.auth)
        .expect(409);
    });

    it("an outsider gets 404, and a removed member can be re-invited", async () => {
      await ctx
        .http()
        .delete(`/pantries/${pantryId}/members/${invitee.userId}`)
        .set(other.auth)
        .expect(404);
      await ctx
        .http()
        .delete(`/pantries/${pantryId}/members/${invitee.userId}`)
        .set(owner.auth)
        .expect(204);
      await invite(owner, invitee.email).expect(201);
      await respond(invitee, "ACCEPTED").expect(200);
      await ctx
        .http()
        .get(`/pantries/${pantryId}`)
        .set(invitee.auth)
        .expect(200);
    });

    it("rejects a member invite while already a member", async () => {
      const res = await invite(owner, invitee.email).expect(409);
      expect(res.body.error.message).toMatch(/already a member/);
    });
  });
});
