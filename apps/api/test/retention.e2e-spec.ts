import { randomUUID } from "node:crypto";

import { RetentionService } from "../src/admin/retention.service.js";
import type { RetentionDto } from "../src/admin/dto/admin.dto.js";
import { PasswordService } from "../src/auth/password.service.js";
import {
  createTestApp,
  registerUser,
  resetDatabase,
  TestContext,
} from "./utils/test-app.js";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Noon UTC, that many days ago. */
const ago = (days: number) =>
  new Date(
    Math.floor(Date.now() / DAY_MS) * DAY_MS + DAY_MS / 2 - days * DAY_MS,
  );
const iso = (date: Date) => date.toISOString().slice(0, 10);
/** Days since Monday: weeks start on Mondays. */
const sinceMonday = (ago(0).getUTCDay() + 6) % 7;

describe("Retention (e2e)", () => {
  let ctx: TestContext;

  const person = async (joined: number, ...activeOn: number[]) => {
    const userId = randomUUID();
    await ctx.prisma.user.create({
      data: {
        userId,
        firstName: "A",
        lastName: "B",
        createdAt: ago(joined),
        activeDays: { create: activeOn.map((d) => ({ activeOn: ago(d) })) },
      },
    });
    return userId;
  };
  const get = (period: "day" | "week"): Promise<RetentionDto> =>
    ctx.app.get(RetentionService).get(period);
  const point = (data: RetentionDto, n: number) => {
    const { eligible, retained } = data.curve[n - 1];
    return `${retained}/${eligible}`;
  };

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("records each user once a day, only with a working login", async () => {
    const user = await registerUser(ctx);
    expect(await ctx.prisma.userActiveDay.count()).toBe(0);
    await ctx.http().get("/auth/me").expect(401);
    const request = () => ctx.http().get("/auth/me").set(user.auth).expect(200);
    await Promise.all([request(), request(), request()]);
    await request();
    const rows = await ctx.prisma.userActiveDay.findMany();
    expect(rows.map((r) => [r.userId, iso(r.activeOn)])).toEqual([
      [user.userId, iso(new Date())],
    ]);
    await ctx.prisma.user.delete({ where: { userId: user.userId } });
    expect(await ctx.prisma.userActiveDay.count()).toBe(0);
  });

  it("is empty before anything is recorded", async () => {
    await person(30);
    const data = await get("week");
    expect(data.trackedSince).toBeNull();
    expect(data.active).toEqual([]);
    expect(data.curve.every((p) => p.eligible === 0)).toBe(true);
    expect(data.cohorts[0]?.retained).toEqual(Array(8).fill(null));
  });

  it("counts users back on each day after joining", async () => {
    await person(10, 10, 9, 7); // back on days 1 and 3
    await person(10, 10, 9); // day 1
    await person(1, 1, 0); // day 1 is today: not over
    const data = await get("day");
    expect(data.trackedSince).toBe(iso(ago(10)));
    expect(data.curve).toHaveLength(14);
    expect(point(data, 1)).toBe("2/2");
    expect(point(data, 2)).toBe("0/2");
    expect(point(data, 3)).toBe("1/2");
    expect(point(data, 9)).toBe("0/2");
    expect(point(data, 10)).toBe("0/0"); // today
    expect(data.cohorts.map((c) => [c.start, c.size])).toEqual([
      [iso(ago(1)), 1],
      [iso(ago(10)), 2],
    ]);
    expect(data.cohorts[1]?.retained).toEqual([
      ...[2, 0, 1, 0, 0, 0, 0, 0, 0],
      ...Array<null>(5).fill(null),
    ]);
    expect(data.cohorts[0]?.retained[0]).toBeNull();
  });

  it("counts weeks from the day each user joined", async () => {
    await person(21, 21, 14); // the first day of week 1
    await person(21, 21, 8); // the last day of week 1
    await person(21, 21, 7); // the first day of week 2
    await person(13, 13, 6); // week 1 isn't over
    const data = await get("week");
    expect(point(data, 1)).toBe("2/3");
    expect(point(data, 2)).toBe("1/3");
    expect(point(data, 3)).toBe("0/0");
  });

  it("ignores periods from before use was recorded", async () => {
    // Joined 60 days ago, but recording began 20 days ago.
    await person(60, 20, 10);
    const data = await get("week");
    expect(data.curve.map((p) => `${p.retained}/${p.eligible}`)).toEqual([
      ...["0/0", "0/0", "0/0", "0/0", "0/0"],
      "0/1", // days 18-12 ago
      "1/1", // days 11-5 ago
      "0/0",
    ]);
  });

  it("leaves out cohorts that haven't all finished a period", async () => {
    // Both joined in the same week, 4 and 0 days into it.
    const monday = sinceMonday + 14;
    await person(monday, monday, monday - 7);
    const late = monday - 6;
    await person(late, late);
    const data = await get("week");
    const cohort = data.cohorts.find((c) => c.start === iso(ago(monday)));
    expect(cohort?.size).toBe(2);
    expect(cohort?.retained[0]).toBe(late >= 14 ? 1 : null);
    expect(point(data, 1)).toBe(late >= 14 ? "1/2" : "1/1");
  });

  it("splits active users into new and returning", async () => {
    const week = sinceMonday + 7; // last week's Monday
    await person(week, week, week - 1, 0); // new last week, returning this week
    await person(100, week, 0); // returning in both
    await person(0, 0); // new this week
    const { active } = await get("week");
    expect(active).toEqual([
      { start: iso(ago(week)), newUsers: 1, returningUsers: 1 },
      { start: iso(ago(sinceMonday)), newUsers: 1, returningUsers: 2 },
    ]);
    const days = (await get("day")).active;
    expect(days).toHaveLength(Math.min(14, week + 1));
    expect(days.at(-1)).toEqual({
      start: iso(ago(0)),
      newUsers: 1,
      returningUsers: 2,
    });
  });

  it("is served to admins, weekly unless asked", async () => {
    const passwordHash = await new PasswordService().hash("Admin-Horse-4242");
    await ctx.prisma.admin.create({
      data: { email: "admin@example.com", passwordHash },
    });
    const login = await ctx
      .http()
      .post("/admin/login")
      .send({ email: "admin@example.com", password: "Admin-Horse-4242" })
      .expect(200);
    const { accessToken } = (login.body as { data: { accessToken: string } })
      .data;
    const fetchPeriod = (query: object) =>
      ctx
        .http()
        .get("/admin/retention")
        .query(query)
        .set("Authorization", `Bearer ${accessToken}`);
    const week = await fetchPeriod({}).expect(200);
    expect(week.body).toMatchObject({ data: { period: "week" } });
    const day = await fetchPeriod({ period: "day" }).expect(200);
    expect(day.body).toMatchObject({ data: { period: "day" } });
    await fetchPeriod({ period: "year" }).expect(400);
    // Admins aren't users, so they aren't recorded.
    expect(await ctx.prisma.userActiveDay.count()).toBe(0);
  });
});
