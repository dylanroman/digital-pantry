-- CreateEnum
CREATE TYPE "invite_status" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'REVOKED');

-- CreateTable
CREATE TABLE "user_auth" (
    "user_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,

    CONSTRAINT "user_auth_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "user" (
    "user_id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "first_name" TEXT NOT NULL,
    "last_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "pantry" (
    "pantry_id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "pantry_name" TEXT NOT NULL,
    "owner_id" UUID NOT NULL,

    CONSTRAINT "pantry_pkey" PRIMARY KEY ("pantry_id")
);

-- CreateTable
CREATE TABLE "pantry_member" (
    "user_id" UUID NOT NULL,
    "pantry_id" UUID NOT NULL,

    CONSTRAINT "pantry_member_pkey" PRIMARY KEY ("user_id","pantry_id")
);

-- CreateTable
CREATE TABLE "pantry_invite" (
    "user_id" UUID NOT NULL,
    "pantry_id" UUID NOT NULL,
    "invited_by" UUID NOT NULL,
    "status" "invite_status" NOT NULL DEFAULT 'PENDING',

    CONSTRAINT "pantry_invite_pkey" PRIMARY KEY ("user_id","pantry_id")
);

-- CreateTable
CREATE TABLE "pantry_food" (
    "pantry_id" UUID NOT NULL,
    "food_id" UUID NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,

    CONSTRAINT "pantry_food_pkey" PRIMARY KEY ("pantry_id","food_id")
);

-- CreateTable
CREATE TABLE "food" (
    "food_id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "fdc_id" INTEGER NOT NULL,
    "food_name" TEXT NOT NULL,
    "brand_id" UUID NOT NULL,
    "serving_size" DECIMAL(10,3) NOT NULL,
    "serving_size_unit" UUID NOT NULL,
    "last_synced_at" TIMESTAMPTZ(3),

    CONSTRAINT "food_pkey" PRIMARY KEY ("food_id")
);

-- CreateTable
CREATE TABLE "brand" (
    "brand_id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "brand_name" TEXT NOT NULL,

    CONSTRAINT "brand_pkey" PRIMARY KEY ("brand_id")
);

-- CreateTable
CREATE TABLE "food_nutrient" (
    "food_id" UUID NOT NULL,
    "nutrient_id" UUID NOT NULL,
    "amount" DECIMAL(14,4) NOT NULL,

    CONSTRAINT "food_nutrient_pkey" PRIMARY KEY ("food_id","nutrient_id")
);

-- CreateTable
CREATE TABLE "nutrient" (
    "nutrient_id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "nutrient_name" TEXT NOT NULL,
    "unit_id" UUID NOT NULL,

    CONSTRAINT "nutrient_pkey" PRIMARY KEY ("nutrient_id")
);

-- CreateTable
CREATE TABLE "unit" (
    "unit_id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "unit_name" TEXT NOT NULL,

    CONSTRAINT "unit_pkey" PRIMARY KEY ("unit_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_auth_email_key" ON "user_auth"("email");

-- CreateIndex
CREATE INDEX "pantry_owner_id_idx" ON "pantry"("owner_id");

-- CreateIndex
CREATE INDEX "pantry_member_pantry_id_idx" ON "pantry_member"("pantry_id");

-- CreateIndex
CREATE INDEX "pantry_invite_pantry_id_idx" ON "pantry_invite"("pantry_id");

-- CreateIndex
CREATE INDEX "pantry_invite_invited_by_idx" ON "pantry_invite"("invited_by");

-- CreateIndex
CREATE INDEX "pantry_food_food_id_idx" ON "pantry_food"("food_id");

-- CreateIndex
CREATE UNIQUE INDEX "food_fdc_id_key" ON "food"("fdc_id");

-- CreateIndex
CREATE INDEX "food_brand_id_idx" ON "food"("brand_id");

-- CreateIndex
CREATE INDEX "food_serving_size_unit_idx" ON "food"("serving_size_unit");

-- CreateIndex
CREATE INDEX "food_food_name_idx" ON "food"("food_name");

-- CreateIndex
CREATE INDEX "brand_brand_name_idx" ON "brand"("brand_name");

-- CreateIndex
CREATE INDEX "food_nutrient_nutrient_id_idx" ON "food_nutrient"("nutrient_id");

-- CreateIndex
CREATE INDEX "nutrient_unit_id_idx" ON "nutrient"("unit_id");

-- CreateIndex
CREATE INDEX "nutrient_nutrient_name_idx" ON "nutrient"("nutrient_name");

-- CreateIndex
CREATE INDEX "unit_unit_name_idx" ON "unit"("unit_name");

-- AddForeignKey
ALTER TABLE "user_auth" ADD CONSTRAINT "user_auth_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pantry" ADD CONSTRAINT "pantry_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "user"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pantry_member" ADD CONSTRAINT "pantry_member_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pantry_member" ADD CONSTRAINT "pantry_member_pantry_id_fkey" FOREIGN KEY ("pantry_id") REFERENCES "pantry"("pantry_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pantry_invite" ADD CONSTRAINT "pantry_invite_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pantry_invite" ADD CONSTRAINT "pantry_invite_invited_by_fkey" FOREIGN KEY ("invited_by") REFERENCES "user"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pantry_invite" ADD CONSTRAINT "pantry_invite_pantry_id_fkey" FOREIGN KEY ("pantry_id") REFERENCES "pantry"("pantry_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pantry_food" ADD CONSTRAINT "pantry_food_pantry_id_fkey" FOREIGN KEY ("pantry_id") REFERENCES "pantry"("pantry_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pantry_food" ADD CONSTRAINT "pantry_food_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "food"("food_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food" ADD CONSTRAINT "food_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brand"("brand_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food" ADD CONSTRAINT "food_serving_size_unit_fkey" FOREIGN KEY ("serving_size_unit") REFERENCES "unit"("unit_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_nutrient" ADD CONSTRAINT "food_nutrient_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "food"("food_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_nutrient" ADD CONSTRAINT "food_nutrient_nutrient_id_fkey" FOREIGN KEY ("nutrient_id") REFERENCES "nutrient"("nutrient_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nutrient" ADD CONSTRAINT "nutrient_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "unit"("unit_id") ON DELETE RESTRICT ON UPDATE CASCADE;
