-- ERD v8: a food's barcode (food_barcode, 1:0..1), so scanning a package
-- finds the matching food in a pantry, e.g. to use it up or remove it.

-- CreateTable
CREATE TABLE "food_barcode" (
    "food_id" UUID NOT NULL,
    "gtin" TEXT NOT NULL,

    CONSTRAINT "food_barcode_pkey" PRIMARY KEY ("food_id")
);

-- CreateIndex
CREATE INDEX "food_barcode_gtin_idx" ON "food_barcode"("gtin");

-- AddForeignKey
ALTER TABLE "food_barcode" ADD CONSTRAINT "food_barcode_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "food"("food_id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "food_barcode" ADD CONSTRAINT "food_barcode_gtin_format" CHECK ("gtin" ~ '^[0-9]{14}$');

-- Backfill: USDA foods imported before this migration get the barcode of
-- the same FoodData Central product in the local copy, if it's loaded.
INSERT INTO "food_barcode" ("food_id", "gtin")
SELECT uf."food_id", g."gtin"
FROM "usda_food" uf
JOIN "fdc_product_gtin" g ON g."fdc_id" = uf."fdc_id"
ON CONFLICT ("food_id") DO NOTHING;
