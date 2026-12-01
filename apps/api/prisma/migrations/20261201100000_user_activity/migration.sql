-- ERD v13: the days each user used the app (user_active_day), for the admin
-- page's retention charts. Starts empty: earlier use wasn't recorded.

-- CreateTable
CREATE TABLE "user_active_day" (
    "user_id" UUID NOT NULL,
    "active_on" DATE NOT NULL,

    CONSTRAINT "user_active_day_pkey" PRIMARY KEY ("user_id","active_on")
);

-- CreateIndex
CREATE INDEX "user_active_day_active_on_idx" ON "user_active_day"("active_on");

-- AddForeignKey
ALTER TABLE "user_active_day" ADD CONSTRAINT "user_active_day_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;
