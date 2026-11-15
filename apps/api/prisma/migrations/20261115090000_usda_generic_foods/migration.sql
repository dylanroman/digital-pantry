-- ERD v7: USDA Foundation and SR Legacy foods (generic foods such as
-- "Bananas, raw") alongside branded foods. usda_food and fdc_product record
-- which FoodData Central dataset a food comes from, and generic foods keep
-- their nutrients (per 100 g) in the local copy, so they import completely
-- without calling the USDA API. Loaded by `pnpm db:load-usda`.

-- CreateEnum
CREATE TYPE "usda_data_type" AS ENUM ('BRANDED', 'FOUNDATION', 'SR_LEGACY');

-- AlterTable
-- Everything already in the local copy is branded.
ALTER TABLE "fdc_product" ADD COLUMN "data_type" "usda_data_type" NOT NULL DEFAULT 'BRANDED';
ALTER TABLE "fdc_product" ALTER COLUMN "data_type" DROP DEFAULT;

-- AlterTable
ALTER TABLE "usda_food" ADD COLUMN     "data_type" "usda_data_type" NOT NULL DEFAULT 'BRANDED';

-- CreateTable
CREATE TABLE "fdc_nutrient" (
    "nutrient_id" INTEGER NOT NULL,
    "nutrient_name" TEXT NOT NULL,
    "unit_name" TEXT NOT NULL,

    CONSTRAINT "fdc_nutrient_pkey" PRIMARY KEY ("nutrient_id")
);

-- CreateTable
CREATE TABLE "fdc_product_nutrient" (
    "fdc_id" INTEGER NOT NULL,
    "nutrient_id" INTEGER NOT NULL,
    "amount" DECIMAL(14,4) NOT NULL,

    CONSTRAINT "fdc_product_nutrient_pkey" PRIMARY KEY ("fdc_id","nutrient_id")
);

-- CreateIndex
CREATE INDEX "fdc_product_nutrient_nutrient_id_idx" ON "fdc_product_nutrient"("nutrient_id");

-- CreateIndex
CREATE INDEX "fdc_product_data_type_idx" ON "fdc_product"("data_type");

-- AddForeignKey
ALTER TABLE "fdc_product_nutrient" ADD CONSTRAINT "fdc_product_nutrient_fdc_id_fkey" FOREIGN KEY ("fdc_id") REFERENCES "fdc_product"("fdc_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fdc_product_nutrient" ADD CONSTRAINT "fdc_product_nutrient_nutrient_id_fkey" FOREIGN KEY ("nutrient_id") REFERENCES "fdc_nutrient"("nutrient_id") ON DELETE RESTRICT ON UPDATE CASCADE;



-- Checks Prisma can't express.
ALTER TABLE "fdc_nutrient" ADD CONSTRAINT "fdc_nutrient_name_not_blank" CHECK (btrim("nutrient_name") <> '' AND btrim("unit_name") <> '');
ALTER TABLE "fdc_product_nutrient" ADD CONSTRAINT "fdc_product_nutrient_amount_non_negative" CHECK ("amount" >= 0);
