-- ERD v10: the grocery list (grocery_item). A food taken out of a pantry goes
-- on that pantry's list until it's back in the pantry or taken off the list.

-- CreateTable
CREATE TABLE "grocery_item" (
    "pantry_id" UUID NOT NULL,
    "food_id" UUID NOT NULL,
    "checked" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "grocery_item_pkey" PRIMARY KEY ("pantry_id","food_id")
);

-- CreateIndex
CREATE INDEX "grocery_item_food_id_idx" ON "grocery_item"("food_id");

-- AddForeignKey
ALTER TABLE "grocery_item" ADD CONSTRAINT "grocery_item_pantry_id_fkey" FOREIGN KEY ("pantry_id") REFERENCES "pantry"("pantry_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grocery_item" ADD CONSTRAINT "grocery_item_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "food"("food_id") ON DELETE CASCADE ON UPDATE CASCADE;
