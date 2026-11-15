-- ERD v6: a local copy of USDA FoodData Central branded foods (fdc_product
-- and its 1:0..1 tables) for fuzzy search, barcode lookup and receipt
-- matching, plus receipt_line_match (receipt lines users confirmed).
-- The rows are loaded by `pnpm db:load-usda`, not by this migration.

-- Trigram matching for fuzzy search (trusted extension; no superuser needed).
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateTable
CREATE TABLE "fdc_product" (
    "fdc_id" INTEGER NOT NULL,
    "food_name" TEXT NOT NULL,

    CONSTRAINT "fdc_product_pkey" PRIMARY KEY ("fdc_id")
);

-- CreateTable
CREATE TABLE "fdc_product_brand" (
    "fdc_id" INTEGER NOT NULL,
    "brand_name" TEXT NOT NULL,

    CONSTRAINT "fdc_product_brand_pkey" PRIMARY KEY ("fdc_id")
);

-- CreateTable
CREATE TABLE "fdc_product_gtin" (
    "fdc_id" INTEGER NOT NULL,
    "gtin" TEXT NOT NULL,

    CONSTRAINT "fdc_product_gtin_pkey" PRIMARY KEY ("fdc_id")
);

-- CreateTable
CREATE TABLE "fdc_product_category" (
    "fdc_id" INTEGER NOT NULL,
    "category_id" UUID NOT NULL,

    CONSTRAINT "fdc_product_category_pkey" PRIMARY KEY ("fdc_id")
);

-- CreateTable
CREATE TABLE "fdc_product_serving" (
    "fdc_id" INTEGER NOT NULL,
    "amount" DECIMAL(10,3) NOT NULL,
    "unit_name" TEXT NOT NULL,

    CONSTRAINT "fdc_product_serving_pkey" PRIMARY KEY ("fdc_id")
);

-- CreateTable
CREATE TABLE "receipt_line_match" (
    "user_id" UUID NOT NULL,
    "line_key" TEXT NOT NULL,
    "food_id" UUID NOT NULL,
    "confirmed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "receipt_line_match_pkey" PRIMARY KEY ("user_id","line_key")
);

-- CreateIndex
CREATE UNIQUE INDEX "fdc_product_gtin_gtin_key" ON "fdc_product_gtin"("gtin");

-- CreateIndex
CREATE INDEX "fdc_product_category_category_id_idx" ON "fdc_product_category"("category_id");

-- CreateIndex
CREATE INDEX "receipt_line_match_line_key_idx" ON "receipt_line_match"("line_key");

-- CreateIndex
CREATE INDEX "receipt_line_match_food_id_idx" ON "receipt_line_match"("food_id");

-- AddForeignKey
ALTER TABLE "fdc_product_brand" ADD CONSTRAINT "fdc_product_brand_fdc_id_fkey" FOREIGN KEY ("fdc_id") REFERENCES "fdc_product"("fdc_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fdc_product_gtin" ADD CONSTRAINT "fdc_product_gtin_fdc_id_fkey" FOREIGN KEY ("fdc_id") REFERENCES "fdc_product"("fdc_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fdc_product_category" ADD CONSTRAINT "fdc_product_category_fdc_id_fkey" FOREIGN KEY ("fdc_id") REFERENCES "fdc_product"("fdc_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fdc_product_category" ADD CONSTRAINT "fdc_product_category_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "category"("category_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fdc_product_serving" ADD CONSTRAINT "fdc_product_serving_fdc_id_fkey" FOREIGN KEY ("fdc_id") REFERENCES "fdc_product"("fdc_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipt_line_match" ADD CONSTRAINT "receipt_line_match_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipt_line_match" ADD CONSTRAINT "receipt_line_match_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "food"("food_id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Checks Prisma can't express.
ALTER TABLE "fdc_product" ADD CONSTRAINT "fdc_product_fdc_id_positive" CHECK ("fdc_id" > 0);
ALTER TABLE "fdc_product" ADD CONSTRAINT "fdc_product_food_name_not_blank" CHECK (btrim("food_name") <> '');
ALTER TABLE "fdc_product_brand" ADD CONSTRAINT "fdc_product_brand_not_blank" CHECK (btrim("brand_name") <> '');
ALTER TABLE "fdc_product_gtin" ADD CONSTRAINT "fdc_product_gtin_format" CHECK ("gtin" ~ '^[0-9]{14}$');
ALTER TABLE "fdc_product_serving" ADD CONSTRAINT "fdc_product_serving_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "fdc_product_serving" ADD CONSTRAINT "fdc_product_serving_unit_not_blank" CHECK (btrim("unit_name") <> '');
ALTER TABLE "receipt_line_match" ADD CONSTRAINT "receipt_line_match_line_key_length" CHECK (char_length("line_key") BETWEEN 1 AND 100);

-- Search text (name + brand, lowercased) with a trigram index. A
-- materialized view rather than a column, so the base tables keep no derived
-- data; `pnpm db:load-usda` refreshes it after loading.
CREATE MATERIALIZED VIEW "fdc_product_search" AS
SELECT p."fdc_id",
       lower(p."food_name" || coalesce(' ' || b."brand_name", '')) AS "search_text"
FROM "fdc_product" p
LEFT JOIN "fdc_product_brand" b ON b."fdc_id" = p."fdc_id";

CREATE UNIQUE INDEX "fdc_product_search_pkey" ON "fdc_product_search" ("fdc_id");
CREATE INDEX "fdc_product_search_trgm_idx" ON "fdc_product_search" USING gin ("search_text" gin_trgm_ops);
