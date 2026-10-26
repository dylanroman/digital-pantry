-- ERD v4: remove every nullable column from `food`.
-- USDA-only and user-only columns move to subtype tables (usda_food, user_food)
-- and the optional brand moves to food_brand, like serving_size.

-- 1. Subtype key: (food_id, source_type) lets each subtype row reference a
--    food *of the matching type*, so a food can never be both kinds.
CREATE UNIQUE INDEX "food_food_id_source_type_key" ON "food"("food_id", "source_type");

-- 2. New tables
CREATE TABLE "usda_food" (
    "food_id" UUID NOT NULL,
    "source_type" "food_source_type" NOT NULL DEFAULT 'USDA_BRANDED',
    "fdc_id" INTEGER NOT NULL,
    "last_synced_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "usda_food_pkey" PRIMARY KEY ("food_id"),
    CONSTRAINT "usda_food_is_usda" CHECK ("source_type" = 'USDA_BRANDED'),
    CONSTRAINT "usda_food_fdc_id_positive" CHECK ("fdc_id" > 0)
);
CREATE UNIQUE INDEX "usda_food_fdc_id_key" ON "usda_food"("fdc_id");
CREATE UNIQUE INDEX "usda_food_food_id_source_type_key" ON "usda_food"("food_id", "source_type");
ALTER TABLE "usda_food" ADD CONSTRAINT "usda_food_food_id_source_type_fkey" FOREIGN KEY ("food_id", "source_type") REFERENCES "food"("food_id", "source_type") ON DELETE CASCADE ON UPDATE RESTRICT;

CREATE TABLE "user_food" (
    "food_id" UUID NOT NULL,
    "source_type" "food_source_type" NOT NULL DEFAULT 'USER_DEFINED',
    "created_by" UUID NOT NULL,
    CONSTRAINT "user_food_pkey" PRIMARY KEY ("food_id"),
    CONSTRAINT "user_food_is_user_defined" CHECK ("source_type" = 'USER_DEFINED')
);
CREATE INDEX "user_food_created_by_idx" ON "user_food"("created_by");
CREATE UNIQUE INDEX "user_food_food_id_source_type_key" ON "user_food"("food_id", "source_type");
ALTER TABLE "user_food" ADD CONSTRAINT "user_food_food_id_source_type_fkey" FOREIGN KEY ("food_id", "source_type") REFERENCES "food"("food_id", "source_type") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "user_food" ADD CONSTRAINT "user_food_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "food_brand" (
    "food_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    CONSTRAINT "food_brand_pkey" PRIMARY KEY ("food_id")
);
CREATE INDEX "food_brand_brand_id_idx" ON "food_brand"("brand_id");
ALTER TABLE "food_brand" ADD CONSTRAINT "food_brand_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "food"("food_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "food_brand" ADD CONSTRAINT "food_brand_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brand"("brand_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 3. Copy existing data. The old CHECKs guarantee USDA rows have fdc_id and
--    user-defined rows have created_by. USDA foods that were never synced
--    (seed data) get their created_at as the import time.
INSERT INTO "usda_food" ("food_id", "source_type", "fdc_id", "last_synced_at")
SELECT "food_id", "source_type", "fdc_id", COALESCE("last_synced_at", "created_at")
FROM "food" WHERE "source_type" = 'USDA_BRANDED';

INSERT INTO "user_food" ("food_id", "source_type", "created_by")
SELECT "food_id", "source_type", "created_by"
FROM "food" WHERE "source_type" = 'USER_DEFINED';

INSERT INTO "food_brand" ("food_id", "brand_id")
SELECT "food_id", "brand_id" FROM "food" WHERE "brand_id" IS NOT NULL;

-- 4. Drop the nullable columns and everything that only applied to them.
ALTER TABLE "food" DROP CONSTRAINT "food_usda_branded_rules";
ALTER TABLE "food" DROP CONSTRAINT "food_user_defined_rules";
ALTER TABLE "food" DROP CONSTRAINT "food_brand_id_fkey";
ALTER TABLE "food" DROP CONSTRAINT "food_created_by_fkey";
DROP INDEX "food_brand_id_idx";
DROP INDEX "food_created_by_idx";
DROP INDEX "food_fdc_id_key";
ALTER TABLE "food" DROP COLUMN "brand_id",
DROP COLUMN "created_by",
DROP COLUMN "fdc_id",
DROP COLUMN "last_synced_at";

-- 5. Rules Prisma can't express. Constraint triggers are DEFERRED, so a food
--    and its subtype row can be inserted (or removed) in either order within
--    one transaction; the check runs at COMMIT.

-- Every food must have its subtype row (exclusivity is already guaranteed by
-- the (food_id, source_type) foreign keys).
CREATE FUNCTION "food_require_subtype"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "food" WHERE "food_id" = NEW."food_id")
     AND NOT EXISTS (SELECT 1 FROM "usda_food" WHERE "food_id" = NEW."food_id")
     AND NOT EXISTS (SELECT 1 FROM "user_food" WHERE "food_id" = NEW."food_id") THEN
    RAISE EXCEPTION 'food % has no usda_food or user_food row', NEW."food_id"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'food_requires_subtype';
  END IF;
  RETURN NULL;
END
$$;

CREATE CONSTRAINT TRIGGER "food_requires_subtype"
AFTER INSERT ON "food"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "food_require_subtype"();

-- A subtype row *is* the food's identity: deleting it (e.g. a user deletion
-- cascading to user_food) deletes the food. If that food is still in another
-- user's pantry, pantry_food's foreign key refuses the whole transaction.
CREATE FUNCTION "food_delete_with_subtype"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "food" WHERE "food_id" = OLD."food_id";
  RETURN NULL;
END
$$;

CREATE CONSTRAINT TRIGGER "usda_food_deletes_food"
AFTER DELETE ON "usda_food"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "food_delete_with_subtype"();

CREATE CONSTRAINT TRIGGER "user_food_deletes_food"
AFTER DELETE ON "user_food"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "food_delete_with_subtype"();
