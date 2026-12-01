-- ERD v14: recipes (from the Wikibooks Cookbook, CC BY-SA 4.0), what they
-- need, ratings and reports, and ingredients on the grocery list. Empty until
-- `pnpm recipes:load`.

CREATE TYPE "recipe_status" AS ENUM ('PUBLISHED', 'HELD', 'HIDDEN', 'REMOVED');
CREATE TYPE "recipe_fact_kind" AS ENUM ('DESCRIPTION', 'SERVINGS', 'TIME');
CREATE TYPE "recipe_line_kind" AS ENUM ('INGREDIENT_HEADING', 'INGREDIENT', 'OPTIONAL_INGREDIENT', 'STEP_HEADING', 'STEP', 'WARNING');
CREATE TYPE "safe_temperature" AS ENUM ('POULTRY', 'GROUND_MEAT', 'WHOLE_MEAT', 'FISH', 'EGGS');
CREATE TYPE "recipe_report_reason" AS ENUM ('SAFETY', 'WRONG', 'COPYRIGHT', 'OTHER');

CREATE TABLE "ingredient" (
    "ingredient_id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "ingredient_name" TEXT NOT NULL,
    "is_staple" BOOLEAN NOT NULL,
    CONSTRAINT "ingredient_pkey" PRIMARY KEY ("ingredient_id")
);
CREATE TABLE "ingredient_alias" (
    "alias" TEXT NOT NULL,
    "ingredient_id" UUID NOT NULL,
    CONSTRAINT "ingredient_alias_pkey" PRIMARY KEY ("alias")
);
CREATE TABLE "recipe" (
    "recipe_id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "source_page_id" INTEGER NOT NULL,
    "source_revision_id" INTEGER NOT NULL,
    "source_title" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" "recipe_status" NOT NULL,
    "required_count" INTEGER NOT NULL,
    "loaded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "recipe_pkey" PRIMARY KEY ("recipe_id")
);
CREATE TABLE "recipe_fact" (
    "recipe_id" UUID NOT NULL,
    "kind" "recipe_fact_kind" NOT NULL,
    "value" TEXT NOT NULL,
    CONSTRAINT "recipe_fact_pkey" PRIMARY KEY ("recipe_id","kind")
);
CREATE TABLE "recipe_line" (
    "recipe_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "kind" "recipe_line_kind" NOT NULL,
    "line" TEXT NOT NULL,
    CONSTRAINT "recipe_line_pkey" PRIMARY KEY ("recipe_id","position")
);
CREATE TABLE "recipe_line_ingredient" (
    "recipe_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "ingredient_id" UUID NOT NULL,
    CONSTRAINT "recipe_line_ingredient_pkey" PRIMARY KEY ("recipe_id","position","ingredient_id")
);
CREATE TABLE "recipe_temperature" (
    "recipe_id" UUID NOT NULL,
    "temperature" "safe_temperature" NOT NULL,
    CONSTRAINT "recipe_temperature_pkey" PRIMARY KEY ("recipe_id","temperature")
);
CREATE TABLE "recipe_issue" (
    "recipe_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    CONSTRAINT "recipe_issue_pkey" PRIMARY KEY ("recipe_id","position")
);
CREATE TABLE "recipe_review" (
    "recipe_id" UUID NOT NULL,
    "reviewed_revision_id" INTEGER NOT NULL,
    "reviewed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "recipe_review_pkey" PRIMARY KEY ("recipe_id")
);
CREATE TABLE "recipe_rating" (
    "recipe_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "stars" SMALLINT NOT NULL,
    "rated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "recipe_rating_pkey" PRIMARY KEY ("recipe_id","user_id")
);
CREATE TABLE "recipe_report" (
    "recipe_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "reason" "recipe_report_reason" NOT NULL,
    "reported_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "recipe_report_pkey" PRIMARY KEY ("recipe_id","user_id")
);
CREATE TABLE "grocery_ingredient" (
    "pantry_id" UUID NOT NULL,
    "ingredient_id" UUID NOT NULL,
    "checked" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "grocery_ingredient_pkey" PRIMARY KEY ("pantry_id","ingredient_id")
);

CREATE UNIQUE INDEX "ingredient_ingredient_name_key" ON "ingredient"("ingredient_name");
CREATE INDEX "ingredient_alias_ingredient_id_idx" ON "ingredient_alias"("ingredient_id");
CREATE UNIQUE INDEX "recipe_source_page_id_key" ON "recipe"("source_page_id");
CREATE INDEX "recipe_status_title_idx" ON "recipe"("status", "title");
CREATE INDEX "recipe_line_ingredient_ingredient_id_idx" ON "recipe_line_ingredient"("ingredient_id");
CREATE INDEX "recipe_rating_user_id_idx" ON "recipe_rating"("user_id");
CREATE INDEX "recipe_report_user_id_idx" ON "recipe_report"("user_id");
CREATE INDEX "grocery_ingredient_ingredient_id_idx" ON "grocery_ingredient"("ingredient_id");

ALTER TABLE "ingredient_alias" ADD CONSTRAINT "ingredient_alias_ingredient_id_fkey" FOREIGN KEY ("ingredient_id") REFERENCES "ingredient"("ingredient_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "recipe_fact" ADD CONSTRAINT "recipe_fact_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipe"("recipe_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "recipe_line" ADD CONSTRAINT "recipe_line_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipe"("recipe_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "recipe_line_ingredient" ADD CONSTRAINT "recipe_line_ingredient_recipe_id_position_fkey" FOREIGN KEY ("recipe_id", "position") REFERENCES "recipe_line"("recipe_id", "position") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "recipe_line_ingredient" ADD CONSTRAINT "recipe_line_ingredient_ingredient_id_fkey" FOREIGN KEY ("ingredient_id") REFERENCES "ingredient"("ingredient_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "recipe_temperature" ADD CONSTRAINT "recipe_temperature_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipe"("recipe_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "recipe_issue" ADD CONSTRAINT "recipe_issue_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipe"("recipe_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "recipe_review" ADD CONSTRAINT "recipe_review_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipe"("recipe_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "recipe_rating" ADD CONSTRAINT "recipe_rating_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipe"("recipe_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "recipe_rating" ADD CONSTRAINT "recipe_rating_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "recipe_report" ADD CONSTRAINT "recipe_report_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipe"("recipe_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "recipe_report" ADD CONSTRAINT "recipe_report_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "grocery_ingredient" ADD CONSTRAINT "grocery_ingredient_pantry_id_fkey" FOREIGN KEY ("pantry_id") REFERENCES "pantry"("pantry_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "grocery_ingredient" ADD CONSTRAINT "grocery_ingredient_ingredient_id_fkey" FOREIGN KEY ("ingredient_id") REFERENCES "ingredient"("ingredient_id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "recipe_rating" ADD CONSTRAINT "recipe_rating_stars" CHECK ("stars" BETWEEN 1 AND 5);
