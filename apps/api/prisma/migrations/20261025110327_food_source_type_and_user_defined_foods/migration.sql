-- Food supports both USDA FoodData Central branded foods and user-defined foods.

-- CreateEnum
CREATE TYPE "food_source_type" AS ENUM ('USDA_BRANDED', 'USER_DEFINED');

-- AlterTable
-- Existing rows all have an fdc_id, so they are backfilled as USDA_BRANDED;
-- the temporary default is dropped right after so new rows must state a source.
ALTER TABLE "food" ADD COLUMN     "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "created_by" UUID,
ADD COLUMN     "source_type" "food_source_type" NOT NULL DEFAULT 'USDA_BRANDED',
ALTER COLUMN "fdc_id" DROP NOT NULL,
ALTER COLUMN "brand_id" DROP NOT NULL,
ALTER COLUMN "serving_size" DROP NOT NULL,
ALTER COLUMN "serving_size_unit" DROP NOT NULL;

ALTER TABLE "food" ALTER COLUMN "source_type" DROP DEFAULT;

-- CreateIndex
CREATE INDEX "food_created_by_idx" ON "food"("created_by");

-- CreateIndex
CREATE INDEX "food_source_type_idx" ON "food"("source_type");

-- AddForeignKey
ALTER TABLE "food" ADD CONSTRAINT "food_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterForeignKey
-- NO ACTION (checked at end of statement) still blocks deleting a food that is
-- in a pantry, but lets deleting a user cascade through their own pantries and
-- their own user-defined foods in a single statement.
ALTER TABLE "pantry_food" DROP CONSTRAINT "pantry_food_food_id_fkey";
ALTER TABLE "pantry_food" ADD CONSTRAINT "pantry_food_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "food"("food_id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddCheckConstraint (not expressible in schema.prisma)
-- USDA foods: valid fdc_id and no creator.
ALTER TABLE "food" ADD CONSTRAINT "food_usda_branded_rules"
  CHECK ("source_type" <> 'USDA_BRANDED' OR ("fdc_id" IS NOT NULL AND "fdc_id" > 0 AND "created_by" IS NULL));

-- User-defined foods: no fdc_id, a creator, and never synced.
ALTER TABLE "food" ADD CONSTRAINT "food_user_defined_rules"
  CHECK ("source_type" <> 'USER_DEFINED' OR ("fdc_id" IS NULL AND "created_by" IS NOT NULL AND "last_synced_at" IS NULL));

-- A serving size needs a unit (and vice versa), and must be positive.
ALTER TABLE "food" ADD CONSTRAINT "food_serving_size_with_unit"
  CHECK (("serving_size" IS NULL) = ("serving_size_unit" IS NULL));
ALTER TABLE "food" ADD CONSTRAINT "food_serving_size_positive"
  CHECK ("serving_size" IS NULL OR "serving_size" > 0);
