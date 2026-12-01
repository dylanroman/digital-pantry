import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { join } from "node:path";

import { INestApplication } from "@nestjs/common";
import { NestExpressApplication } from "@nestjs/platform-express";
import { Test, TestingModuleBuilder } from "@nestjs/testing";
import request from "supertest";
import type { App } from "supertest/types.js";

import {
  type FdcGenericSource,
  GENERIC_FILES,
  type GenericDataType,
  loadFdcGenericFoods,
  loadFdcProducts,
} from "../../prisma/fdc-products-loader.js";
import { seedCatalog } from "../../prisma/seed-catalog.js";
import { AppModule } from "../../src/app.module.js";
import { configureApp } from "../../src/app.setup.js";
import { PrismaService } from "../../src/prisma/prisma.service.js";

export interface TestContext {
  app: INestApplication<App>;
  prisma: PrismaService;
  http: () => ReturnType<typeof request>;
  close: () => Promise<void>;
}

/**
 * Boots the real AppModule with the same HTTP setup as main.ts.
 * `customize` can override providers (e.g. tighter rate limits).
 */
export async function createTestApp(
  customize: (builder: TestingModuleBuilder) => TestingModuleBuilder = (b) => b,
): Promise<TestContext> {
  const moduleRef = await customize(
    Test.createTestingModule({ imports: [AppModule] }),
  ).compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>({
    logger: false,
  });
  configureApp(app);
  await app.init();

  const prisma = app.get(PrismaService);
  return {
    app,
    prisma,
    http: () => request(app.getHttpServer()),
    close: () => app.close(),
  };
}

// `category` is USDA reference data loaded by a migration, so it's not reset.
const TABLES = [
  "recipe",
  "ingredient",
  "admin",
  "rate_limit_window",
  "user_session",
  "receipt_line_match",
  "fdc_product",
  "fdc_nutrient",
  "grocery_item",
  "pantry_food_note",
  "pantry_food",
  "food_category",
  "food_nutrient",
  "pantry_invite",
  "pantry_member",
  "pantry",
  "user_auth",
  "user",
  "food",
  "nutrient",
  "brand",
  "unit",
];

/** Empties every table and reloads the sample catalog. */
export async function resetDatabase(prisma: PrismaService): Promise<void> {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE ${TABLES.map((table) => `"${table}"`).join(", ")} CASCADE`,
  );
  await prisma.$executeRawUnsafe(
    "REFRESH MATERIALIZED VIEW fdc_product_search",
  );
  await seedCatalog(prisma);
}

export const STRONG_PASSWORD = "Correct-Horse-42";

export interface RegisteredUser {
  userId: string;
  email: string;
  password: string;
  token: string;
  auth: { Authorization: string };
}

export async function registerUser(
  ctx: TestContext,
  overrides: Partial<{
    email: string;
    firstName: string;
    lastName: string;
  }> = {},
): Promise<RegisteredUser> {
  const email = overrides.email ?? `user-${randomUUID()}@example.com`;
  const res = await ctx
    .http()
    .post("/auth/register")
    .send({
      email,
      password: STRONG_PASSWORD,
      firstName: overrides.firstName ?? "Test",
      lastName: overrides.lastName ?? "User",
    })
    .expect(201);

  const body = res.body as {
    data: { accessToken: string; user: { userId: string; email: string } };
  };
  return {
    userId: body.data.user.userId,
    email: body.data.user.email,
    password: STRONG_PASSWORD,
    token: body.data.accessToken,
    auth: { Authorization: `Bearer ${body.data.accessToken}` },
  };
}

export async function createPantry(
  ctx: TestContext,
  owner: RegisteredUser,
  pantryName = "Test Pantry",
): Promise<string> {
  const res = await ctx
    .http()
    .post("/pantries")
    .set(owner.auth)
    .send({ pantryName })
    .expect(201);
  return (res.body as { data: { pantryId: string } }).data.pantryId;
}

/** Owner invites `invitee`, invitee accepts. */
export async function addMember(
  ctx: TestContext,
  owner: RegisteredUser,
  invitee: RegisteredUser,
  pantryId: string,
): Promise<void> {
  await ctx
    .http()
    .post(`/pantries/${pantryId}/invites`)
    .set(owner.auth)
    .send({ email: invitee.email })
    .expect(201);
  await ctx
    .http()
    .patch(`/invites/${pantryId}/${invitee.userId}`)
    .set(invitee.auth)
    .send({ status: "ACCEPTED" })
    .expect(200);
}

/** Inserts a user-defined food (supertype + user_food subtype) directly. */
export function createUserFood(
  prisma: PrismaService,
  createdBy: string,
  foodName = "Test Food",
) {
  return prisma.food.create({
    data: {
      sourceType: "USER_DEFINED",
      foodName,
      userFood: { create: { createdBy } },
    },
  });
}

/** Loads test/fixtures/fdc-bulk-sample into the local USDA copy. */
export function loadSampleFdcProducts(prisma: PrismaService) {
  const dir = join(import.meta.dirname, "../fixtures/fdc-bulk-sample");
  return loadFdcProducts(prisma, {
    brandedFood: () => createReadStream(join(dir, "branded_food.csv")),
    food: () => createReadStream(join(dir, "food.csv")),
  });
}

/** Loads test/fixtures/fdc-foundation-sample or fdc-sr-legacy-sample. */
export function loadSampleGenericFoods(
  prisma: PrismaService,
  dataType: GenericDataType,
) {
  const dir = join(
    import.meta.dirname,
    dataType === "FOUNDATION"
      ? "../fixtures/fdc-foundation-sample"
      : "../fixtures/fdc-sr-legacy-sample",
  );
  const source = {} as FdcGenericSource;
  for (const file of GENERIC_FILES) {
    source[file] = () => createReadStream(join(dir, file));
  }
  return loadFdcGenericFoods(prisma, source, dataType);
}
