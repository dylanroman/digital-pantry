-- Serving size moves out of `food` into its own table (at most one per food).

-- CreateTable
CREATE TABLE "serving_size" (
    "food_id" UUID NOT NULL,
    "amount" DECIMAL(10,3) NOT NULL,
    "unit_id" UUID NOT NULL,

    CONSTRAINT "serving_size_pkey" PRIMARY KEY ("food_id")
);

-- CreateIndex
CREATE INDEX "serving_size_unit_id_idx" ON "serving_size"("unit_id");

-- AddForeignKey
ALTER TABLE "serving_size" ADD CONSTRAINT "serving_size_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "food"("food_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "serving_size" ADD CONSTRAINT "serving_size_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "unit"("unit_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddCheckConstraint (not expressible in schema.prisma)
ALTER TABLE "serving_size" ADD CONSTRAINT "serving_size_amount_positive" CHECK ("amount" > 0);

-- Copy existing serving sizes. The old CHECK constraints guarantee size and
-- unit were set together and the size was > 0.
INSERT INTO "serving_size" ("food_id", "amount", "unit_id")
SELECT "food_id", "serving_size", "serving_size_unit"
FROM "food"
WHERE "serving_size" IS NOT NULL;

-- Drop the old columns (and the constraints/index that only applied to them).
ALTER TABLE "food" DROP CONSTRAINT "food_serving_size_with_unit";
ALTER TABLE "food" DROP CONSTRAINT "food_serving_size_positive";
ALTER TABLE "food" DROP CONSTRAINT "food_serving_size_unit_fkey";
DROP INDEX "food_serving_size_unit_idx";
ALTER TABLE "food" DROP COLUMN "serving_size",
DROP COLUMN "serving_size_unit";
