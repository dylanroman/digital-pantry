import { randomUUID } from "node:crypto";

import { FOODS, NUTRIENTS, UNITS, BRANDS } from "../prisma/seed-data.js";
import { AllExceptionsFilter } from "../src/common/filters/all-exceptions.filter.js";
import {
  createPantry,
  createTestApp,
  createUserFood,
  registerUser,
  RegisteredUser,
  resetDatabase,
  TestContext,
} from "./utils/test-app.js";

/** Verifies the keys, foreign keys, and checks from the ERD at the database level. */
describe("Database constraints (e2e)", () => {
  let ctx: TestContext;
  let owner: RegisteredUser;
  let pantryId: string;
  const filter = new AllExceptionsFilter();

  const captureError = async (op: Promise<unknown>): Promise<unknown> => {
    try {
      await op;
    } catch (error) {
      return error;
    }
    throw new Error("Expected the operation to fail");
  };
  const prismaCode = async (op: Promise<unknown>): Promise<string> =>
    ((await captureError(op)) as { code?: string }).code ?? "UNKNOWN";

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    owner = await registerUser(ctx);
    pantryId = await createPantry(ctx, owner);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("composite primary keys reject duplicates (P2002 -> 409)", async () => {
    const { prisma } = ctx;
    // Owner is already a member via POST /pantries.
    const memberDup = prisma.pantryMember.create({
      data: { userId: owner.userId, pantryId },
    });
    expect(await prismaCode(memberDup)).toBe("P2002");

    await prisma.pantryFood.create({
      data: { pantryId, foodId: FOODS.oats.foodId, quantity: 1 },
    });
    const foodDup = prisma.pantryFood.create({
      data: { pantryId, foodId: FOODS.oats.foodId, quantity: 2 },
    });
    expect(await prismaCode(foodDup)).toBe("P2002");

    const nutrientDup = prisma.foodNutrient.create({
      data: {
        foodId: FOODS.oats.foodId,
        nutrientId: NUTRIENTS.protein.nutrientId,
        amount: 1,
      },
    });
    expect(await prismaCode(nutrientDup)).toBe("P2002");

    const error = await captureError(
      prisma.pantryFood.create({
        data: { pantryId, foodId: FOODS.oats.foodId, quantity: 2 },
      }),
    );
    expect(filter.normalize(error)).toMatchObject({
      statusCode: 409,
      code: "UNIQUE_CONSTRAINT_VIOLATION",
    });
  });

  it("unique constraints: user_auth.email and usda_food.fdc_id", async () => {
    const other = await ctx.prisma.user.create({
      data: { firstName: "X", lastName: "Y" },
    });
    const emailDup = ctx.prisma.userAuth.create({
      data: { userId: other.userId, email: owner.email },
    });
    expect(await prismaCode(emailDup)).toBe("P2002");

    const fdcDup = ctx.prisma.food.create({
      data: {
        sourceType: "USDA_BRANDED",
        foodName: "Copy",
        usdaFood: {
          create: { fdcId: FOODS.oats.fdcId, lastSyncedAt: new Date() },
        },
      },
    });
    expect(await prismaCode(fdcDup)).toBe("P2002");
  });

  it("foreign keys reject references to missing rows (P2003 -> 409)", async () => {
    const { prisma } = ctx;
    // A food without a serving size, so only the unit FK can fail.
    const bareFood = await createUserFood(prisma, owner.userId, "Bare");
    const cases = [
      prisma.pantryFood.create({
        data: { pantryId, foodId: randomUUID(), quantity: 1 },
      }),
      prisma.pantryMember.create({ data: { pantryId, userId: randomUUID() } }),
      prisma.pantryInvite.create({
        data: { pantryId, userId: owner.userId, invitedBy: randomUUID() },
      }),
      prisma.pantry.create({
        data: { pantryName: "Orphan", ownerId: randomUUID() },
      }),
      prisma.userAuth.create({
        data: {
          userId: randomUUID(),
          email: "orphan@example.com",
        },
      }),
      prisma.userPassword.create({
        data: { userId: randomUUID(), passwordHash: "x" },
      }),
      prisma.userOAuthAccount.create({
        data: {
          provider: "GOOGLE",
          providerSubject: "orphan-sub",
          userId: randomUUID(),
        },
      }),
      prisma.foodBrand.create({
        data: { foodId: bareFood.foodId, brandId: randomUUID() },
      }),
      prisma.foodBrand.create({
        data: { foodId: randomUUID(), brandId: BRANDS.generic.brandId },
      }),
      prisma.servingSize.create({
        data: { foodId: randomUUID(), amount: 1, unitId: UNITS.g.unitId },
      }),
      prisma.servingSize.create({
        data: { foodId: bareFood.foodId, amount: 1, unitId: randomUUID() },
      }),
      prisma.nutrient.create({
        data: { nutrientName: "X", unitId: randomUUID() },
      }),
    ];
    for (const op of cases) expect(await prismaCode(op)).toBe("P2003");

    const error = await captureError(
      prisma.pantryFood.create({
        data: { pantryId, foodId: randomUUID(), quantity: 1 },
      }),
    );
    expect(filter.normalize(error)).toMatchObject({
      statusCode: 409,
      code: "FOREIGN_KEY_VIOLATION",
    });
  });

  it("RESTRICT: catalog rows in use cannot be deleted", async () => {
    const { prisma } = ctx;
    await prisma.pantryFood.create({
      data: { pantryId, foodId: FOODS.oats.foodId, quantity: 1 },
    });
    expect(
      await prismaCode(
        prisma.food.delete({ where: { foodId: FOODS.oats.foodId } }),
      ),
    ).toBe("P2003");
    expect(
      await prismaCode(
        prisma.brand.delete({ where: { brandId: BRANDS.sunrise.brandId } }),
      ),
    ).toBe("P2003");
    expect(
      await prismaCode(
        prisma.unit.delete({ where: { unitId: UNITS.g.unitId } }),
      ),
    ).toBe("P2003");
    expect(
      await prismaCode(
        prisma.nutrient.delete({
          where: { nutrientId: NUTRIENTS.protein.nutrientId },
        }),
      ),
    ).toBe("P2003");
  });

  it("CASCADE: deleting a user removes credentials, owned pantries, memberships, and invites", async () => {
    const { prisma } = ctx;
    const guest = await registerUser(ctx);
    await ctx
      .http()
      .post(`/pantries/${pantryId}/invites`)
      .set(owner.auth)
      .send({ email: guest.email })
      .expect(201);

    await prisma.user.delete({ where: { userId: owner.userId } });
    expect(
      await prisma.userAuth.count({ where: { userId: owner.userId } }),
    ).toBe(0);
    expect(await prisma.pantry.count({ where: { pantryId } })).toBe(0);
    expect(await prisma.pantryMember.count({ where: { pantryId } })).toBe(0);
    expect(await prisma.pantryInvite.count({ where: { pantryId } })).toBe(0);
    expect(await prisma.user.count({ where: { userId: guest.userId } })).toBe(
      1,
    );
  });

  it("CASCADE: deleting a food removes its nutrient rows", async () => {
    const { prisma } = ctx;
    await prisma.food.delete({ where: { foodId: FOODS.banana.foodId } });
    expect(
      await prisma.foodNutrient.count({
        where: { foodId: FOODS.banana.foodId },
      }),
    ).toBe(0);
  });

  it("CHECK: pantry_food.quantity can never be negative", async () => {
    await expect(
      ctx.prisma
        .$executeRaw`INSERT INTO pantry_food (pantry_id, food_id, quantity) VALUES (${pantryId}::uuid, ${FOODS.oats.foodId}::uuid, -1)`,
    ).rejects.toThrow(/pantry_food_quantity_non_negative/);
  });

  it("stores decimals exactly", async () => {
    const row = await ctx.prisma.pantryFood.create({
      data: { pantryId, foodId: FOODS.rice.foodId, quantity: "0.1" },
    });
    const updated = await ctx.prisma.pantryFood.update({
      where: { pantryId_foodId: { pantryId, foodId: row.foodId } },
      data: { quantity: { increment: "0.2" } },
    });
    expect(updated.quantity.toFixed(3)).toBe("0.300");
  });
});

/** Food.source_type rules, enforced by CHECK constraints. */
/**
 * ERD v4: food is a supertype with exactly one subtype row (usda_food or
 * user_food); brand and serving size are optional 1:0..1 tables. No column
 * anywhere is nullable.
 */
describe("Food subtype constraints (e2e)", () => {
  let ctx: TestContext;
  let owner: RegisteredUser;

  const captureError = async (op: Promise<unknown>): Promise<unknown> => {
    try {
      await op;
    } catch (error) {
      return error;
    }
    throw new Error("Expected the operation to fail");
  };
  const message = async (op: Promise<unknown>) =>
    String(((await captureError(op)) as Error).message);
  const code = async (op: Promise<unknown>) =>
    ((await captureError(op)) as { code?: string }).code;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    owner = await registerUser(ctx);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("no column in the schema is nullable", async () => {
    const rows = await ctx.prisma.$queryRaw<{ column: string }[]>`
      SELECT table_name || '.' || column_name AS "column"
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name <> '_prisma_migrations'
        AND is_nullable = 'YES'`;
    expect(rows).toEqual([]);
  });

  it("every food needs its subtype row (checked at commit)", async () => {
    const error = await captureError(
      ctx.prisma.food.create({
        data: { sourceType: "USDA_BRANDED", foodName: "No subtype" },
      }),
    );
    expect(String((error as Error).message)).toMatch(
      /has no usda_food or user_food row/,
    );
    expect(new AllExceptionsFilter().normalize(error)).toMatchObject({
      statusCode: 400,
      code: "CHECK_CONSTRAINT_VIOLATION",
    });
    expect(
      await ctx.prisma.food.count({ where: { foodName: "No subtype" } }),
    ).toBe(0);

    // Supertype + subtype in one transaction is fine (either order).
    await ctx.prisma.$transaction(async (tx) => {
      const food = await tx.food.create({
        data: { sourceType: "USER_DEFINED", foodName: "Two steps" },
      });
      await tx.userFood.create({
        data: { foodId: food.foodId, createdBy: owner.userId },
      });
    });
  });

  it("a subtype must match the food's source_type, so a food can't be both kinds", async () => {
    const { prisma } = ctx;
    const userFood = await createUserFood(prisma, owner.userId, "Mine");

    // usda_food(food_id, 'USDA_BRANDED') has no matching food row.
    expect(
      await code(
        prisma.usdaFood.create({
          data: {
            foodId: userFood.foodId,
            fdcId: 123,
            lastSyncedAt: new Date(),
          },
        }),
      ),
    ).toBe("P2003");

    // The subtype's source_type is pinned by a CHECK.
    expect(
      await message(
        prisma.$executeRaw`INSERT INTO usda_food (food_id, source_type, fdc_id, last_synced_at)
          VALUES (${userFood.foodId}::uuid, 'USER_DEFINED', 5, now())`,
      ),
    ).toMatch(/usda_food_is_usda/);

    // A food's type can't be changed while its subtype row exists.
    expect(
      await code(
        prisma.food.update({
          where: { foodId: userFood.foodId },
          data: { sourceType: "USDA_BRANDED" },
        }),
      ),
    ).toBeDefined();
  });

  it("usda_food.fdc_id must be positive and unique", async () => {
    const create = (fdcId: number) =>
      ctx.prisma.food.create({
        data: {
          sourceType: "USDA_BRANDED",
          foodName: `FDC ${fdcId}`,
          usdaFood: { create: { fdcId, lastSyncedAt: new Date() } },
        },
      });
    expect(await message(create(0))).toMatch(/usda_food_fdc_id_positive/);
    await create(42);
    expect(await code(create(42))).toBe("P2002");
  });

  it("brand is optional and at most one per food", async () => {
    const { prisma } = ctx;
    const food = await createUserFood(prisma, owner.userId);
    await prisma.foodBrand.create({
      data: { foodId: food.foodId, brandId: BRANDS.generic.brandId },
    });
    expect(
      await code(
        prisma.foodBrand.create({
          data: { foodId: food.foodId, brandId: BRANDS.sunrise.brandId },
        }),
      ),
    ).toBe("P2002");
    // Brands in use can't be deleted; the brand row goes with its food.
    expect(
      await code(
        prisma.brand.delete({ where: { brandId: BRANDS.generic.brandId } }),
      ),
    ).toBe("P2003");
    await prisma.food.delete({ where: { foodId: food.foodId } });
    expect(
      await prisma.foodBrand.count({ where: { foodId: food.foodId } }),
    ).toBe(0);
  });

  it("serving_size: at most one per food, positive amount, cascades with the food", async () => {
    const { prisma } = ctx;
    const food = await createUserFood(prisma, owner.userId, "S");

    expect(
      await message(
        prisma.servingSize.create({
          data: { foodId: food.foodId, amount: 0, unitId: UNITS.g.unitId },
        }),
      ),
    ).toMatch(/serving_size_amount_positive/);

    await prisma.servingSize.create({
      data: { foodId: food.foodId, amount: 5, unitId: UNITS.g.unitId },
    });
    expect(
      await code(
        prisma.servingSize.create({
          data: { foodId: food.foodId, amount: 10, unitId: UNITS.ml.unitId },
        }),
      ),
    ).toBe("P2002");

    await prisma.food.delete({ where: { foodId: food.foodId } });
    expect(
      await prisma.servingSize.count({ where: { foodId: food.foodId } }),
    ).toBe(0);
  });

  it("serving_size.unit_id is RESTRICT: units used by a serving size can't be deleted", async () => {
    const unit = await ctx.prisma.unit.create({ data: { unitName: "bar" } });
    const food = await createUserFood(ctx.prisma, owner.userId, "Bar");
    await ctx.prisma.servingSize.create({
      data: { foodId: food.foodId, amount: 1, unitId: unit.unitId },
    });
    expect(
      await code(ctx.prisma.unit.delete({ where: { unitId: unit.unitId } })),
    ).toBe("P2003");
  });

  it("deleting a subtype row deletes the food", async () => {
    const food = await createUserFood(ctx.prisma, owner.userId);
    await ctx.prisma.userFood.delete({ where: { foodId: food.foodId } });
    expect(
      await ctx.prisma.food.count({ where: { foodId: food.foodId } }),
    ).toBe(0);
  });

  it("deleting a user deletes their foods, including foods stocked in their own pantries", async () => {
    const { prisma } = ctx;
    const food = await createUserFood(prisma, owner.userId, "Mine");
    const pantryId = await createPantry(ctx, owner);
    await prisma.pantryFood.create({
      data: { pantryId, foodId: food.foodId, quantity: 1 },
    });

    await prisma.user.delete({ where: { userId: owner.userId } });
    expect(await prisma.food.count({ where: { foodId: food.foodId } })).toBe(0);
  });

  it("deleting a user is refused while their food is in someone else's pantry", async () => {
    const { prisma } = ctx;
    const other = await registerUser(ctx);
    const food = await createUserFood(prisma, owner.userId, "Shared");
    const otherPantry = await createPantry(ctx, other);
    await prisma.pantryFood.create({
      data: { pantryId: otherPantry, foodId: food.foodId, quantity: 1 },
    });

    expect(
      await captureError(
        prisma.user.delete({ where: { userId: owner.userId } }),
      ),
    ).toBeDefined();
    expect(await prisma.user.count({ where: { userId: owner.userId } })).toBe(
      1,
    );
    expect(await prisma.food.count({ where: { foodId: food.foodId } })).toBe(1);
  });
});
