import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { join } from "node:path";

import { JwtService } from "@nestjs/jwt";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

import { MAX_FAILED_LOGINS } from "../src/auth/login-attempts.service.js";
import { FOODS } from "../prisma/seed-data.js";
import {
  addMember,
  createPantry,
  createTestApp,
  createUserFood,
  registerUser,
  resetDatabase,
  TestContext,
} from "./utils/test-app.js";

const EMAIL = "admin@example.com";
const PASSWORD = "Admin-Horse-4242";
const API_DIR = join(import.meta.dirname, "..");

/** Runs the real script, answering its questions. */
function createAdmin(...answers: string[]) {
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", "scripts/create-admin.ts"],
    {
      cwd: API_DIR,
      env: process.env,
      input: answers.map((answer) => `${answer}\n`).join(""),
      encoding: "utf8",
    },
  );
  return { status: result.status, output: result.stdout + result.stderr };
}

describe("Admin (e2e)", () => {
  let ctx: TestContext;
  type Auth = { Authorization: string };

  const login = (password = PASSWORD, email = EMAIL) =>
    ctx.http().post("/admin/login").send({ email, password });
  const admin = async (): Promise<Auth> => {
    const res = await login().expect(200);
    const { data } = res.body as { data: { accessToken: string } };
    return { Authorization: `Bearer ${data.accessToken}` };
  };
  const routes = (userId: string = randomUUID()) =>
    [
      ["get", "/admin/stats"],
      ["get", "/admin/retention"],
      ["get", "/admin/users"],
      ["post", "/admin/logout"],
      ["post", `/admin/users/${userId}/logout`],
      ["delete", `/admin/users/${userId}`],
    ] as const;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    expect(createAdmin(` ${EMAIL.toUpperCase()}`, PASSWORD, PASSWORD)).toEqual({
      status: 0,
      output: expect.stringContaining(`Created the admin ${EMAIL}`),
    });
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe("creating an admin", () => {
    it("stores only a hash and never prints the password", async () => {
      const row = await ctx.prisma.admin.findUniqueOrThrow({
        where: { email: EMAIL },
      });
      expect(row.passwordHash).toMatch(/^\$argon2id\$/);
      const { output } = createAdmin("b@example.com", PASSWORD, PASSWORD);
      expect(output).not.toContain(PASSWORD);
    });

    it.each([
      ["not an email", ["nope"], /isn't an email/],
      ["a weak password", ["b@example.com", "password"], /12-128 characters/],
      [
        "different passwords",
        ["b@example.com", PASSWORD, `${PASSWORD}x`],
        /don't match/,
      ],
      ["no answers", ["b@example.com"], /Cancelled/],
      ["not replacing an admin", [EMAIL, "n"], /Nothing changed/],
    ])("refuses %s", async (_case, answers, message) => {
      const result = createAdmin(...answers);
      expect(result.status).toBe(1);
      expect(result.output).toMatch(message);
      expect(await ctx.prisma.admin.count()).toBe(1);
      await login().expect(200);
    });

    it("gives an admin a new password and ends its sessions", async () => {
      const auth = await admin();
      const password = "New-Admin-Horse-1";
      expect(createAdmin(EMAIL, "y", password, password).status).toBe(0);
      await ctx.http().get("/admin/stats").set(auth).expect(401);
      await login().expect(401);
      await login(password).expect(200);
    });
  });

  it("rejects wrong logins the same way, and makes the email wait", async () => {
    const unknown = await login(PASSWORD, "who@example.com").expect(401);
    for (let i = 0; i < MAX_FAILED_LOGINS; i++) {
      const res = await login("Wrong-Password-1").expect(401);
      expect(res.body.error.message).toBe(unknown.body.error.message);
    }
    await login().expect(429);
  });

  it("is only for admins: users and admins can't use each other's tokens", async () => {
    const user = await registerUser(ctx, { email: EMAIL });
    const auth = await admin();
    for (const [method, path] of routes(user.userId)) {
      await ctx.http()[method](path).expect(401);
      await ctx.http()[method](path).set(user.auth).expect(401);
    }
    await ctx.http().get("/auth/me").set(auth).expect(401);
    await ctx.http().get("/pantries").set(auth).expect(401);

    // Nor a token with the admin's audience but a user's session.
    const session = await ctx.prisma.userSession.findFirstOrThrow();
    const forged = await ctx.app
      .get(JwtService)
      .signAsync(
        { sub: user.userId, sid: session.sessionId },
        { audience: "digital-pantry-clients:admin" },
      );
    await ctx
      .http()
      .get("/admin/stats")
      .set("Authorization", `Bearer ${forged}`)
      .expect(401);
    // The user's login doesn't work as an admin's, nor the other way around.
    await login(user.password).expect(401);
    await ctx
      .http()
      .post("/auth/login")
      .send({ email: EMAIL, password: PASSWORD })
      .expect(401);
  });

  it("ends sessions on logout and expiry", async () => {
    const auth = await admin();
    await ctx.http().post("/admin/logout").set(auth).expect(204);
    await ctx.http().get("/admin/stats").set(auth).expect(401);
    const second = await admin();
    await ctx.prisma.adminSession.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await ctx.http().get("/admin/stats").set(second).expect(401);
  });

  it("isn't in the API docs", () => {
    const document = SwaggerModule.createDocument(
      ctx.app,
      new DocumentBuilder().build(),
    );
    const paths = Object.keys(document.paths);
    expect(paths).toContain("/auth/login");
    expect(paths.filter((path) => path.includes("admin"))).toEqual([]);
    expect(JSON.stringify(document)).not.toMatch(/admin/i);
  });

  it("shows totals", async () => {
    const user = await registerUser(ctx);
    const other = await registerUser(ctx);
    await createPantry(ctx, user);
    await createUserFood(ctx.prisma, user.userId);
    await ctx.http().post("/auth/logout").set(other.auth).expect(204);
    await ctx.prisma.user.update({
      where: { userId: other.userId },
      data: { createdAt: new Date("2026-01-01") },
    });
    const auth = await admin();
    const res = await ctx.http().get("/admin/stats").set(auth).expect(200);
    expect(res.body.data).toEqual({
      email: EMAIL,
      users: 2,
      newUsers: 1,
      loggedInUsers: 1,
      pantries: 1,
      customFoods: 1,
    });
  });

  it("lists and searches users, without secrets", async () => {
    const ada = await registerUser(ctx, {
      firstName: "Ada",
      lastName: "Lovelace",
      email: "ada@pantry.test",
    });
    await createPantry(ctx, ada);
    await registerUser(ctx, { firstName: "Grace", lastName: "Hopper" });
    const auth = await admin();
    const search = async (query: object) => {
      const res = await ctx
        .http()
        .get("/admin/users")
        .query(query)
        .set(auth)
        .expect(200);
      expect(res.text).not.toMatch(/argon2|hash/i);
      return res.body as { data: { firstName: string }[]; meta: object };
    };
    const all = await search({});
    expect(all.data.map((u) => u.firstName)).toEqual(["Grace", "Ada"]);
    expect((await search({ search: "love ADA" })).data).toEqual([
      {
        userId: ada.userId,
        email: "ada@pantry.test",
        firstName: "Ada",
        lastName: "Lovelace",
        createdAt: expect.any(String),
        password: true,
        google: false,
        ownedPantries: 1,
        activeSessions: 1,
      },
    ]);
    expect((await search({ search: "pantry.test" })).data).toHaveLength(1);
    expect(await search({ page: 2, pageSize: 1 })).toMatchObject({
      data: [{ firstName: "Ada" }],
      meta: { totalItems: 2, totalPages: 2 },
    });
  });

  it("logs a user out everywhere", async () => {
    const user = await registerUser(ctx);
    const auth = await admin();
    const url = `/admin/users/${user.userId}/logout`;
    await ctx.http().post(url).set(auth).expect(204);
    await ctx.http().get("/auth/me").set(user.auth).expect(401);
    await ctx
      .http()
      .post(`/admin/users/${randomUUID()}/logout`)
      .set(auth)
      .expect(404);
  });

  it("deletes a user with their pantries and foods", async () => {
    const user = await registerUser(ctx);
    const member = await registerUser(ctx);
    const pantryId = await createPantry(ctx, user);
    await addMember(ctx, user, member, pantryId);
    const { foodId } = await createUserFood(ctx.prisma, user.userId);
    const addFood = (pantry: string, id: string, as = user) =>
      ctx
        .http()
        .post(`/pantries/${pantry}/foods`)
        .set(as.auth)
        .send({ foodId: id, quantity: "1" })
        .expect(201);
    await addFood(pantryId, foodId);
    await addFood(pantryId, FOODS.oats.foodId);
    const auth = await admin();
    const url = `/admin/users/${user.userId}`;

    // Not while their food is in someone else's pantry.
    const other = await createPantry(ctx, member);
    await addFood(other, foodId, member);
    const res = await ctx.http().delete(url).set(auth).expect(409);
    expect(res.body.error.code).toBe("USER_FOODS_IN_USE");
    await ctx
      .http()
      .delete(`/pantries/${other}/foods/${foodId}`)
      .set(member.auth)
      .expect(204);

    await ctx.http().delete(url).set(auth).expect(204);
    await ctx.http().get("/auth/me").set(user.auth).expect(401);
    await ctx.http().get(`/pantries/${pantryId}`).set(member.auth).expect(404);
    expect(await ctx.prisma.food.count({ where: { foodId } })).toBe(0);
    await ctx.http().get("/auth/me").set(member.auth).expect(200);
    await ctx.http().delete(url).set(auth).expect(404);
  });
});
