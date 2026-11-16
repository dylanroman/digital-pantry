-- ERD v9: Sign in with Google. Passwords move to user_password (1:0..1),
-- since users who sign up with Google have none, and linked external
-- accounts live in user_oauth_account. Still no nullable columns.

-- CreateEnum
CREATE TYPE "auth_provider" AS ENUM ('GOOGLE');

-- CreateTable
CREATE TABLE "user_password" (
    "user_id" UUID NOT NULL,
    "password_hash" TEXT NOT NULL,

    CONSTRAINT "user_password_pkey" PRIMARY KEY ("user_id")
);

-- Copy every existing password hash before dropping the old column.
INSERT INTO "user_password" ("user_id", "password_hash")
SELECT "user_id", "password_hash" FROM "user_auth";

ALTER TABLE "user_auth" DROP COLUMN "password_hash";

-- CreateTable
CREATE TABLE "user_oauth_account" (
    "provider" "auth_provider" NOT NULL,
    "provider_subject" TEXT NOT NULL,
    "user_id" UUID NOT NULL,
    "linked_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_oauth_account_pkey" PRIMARY KEY ("provider","provider_subject")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_oauth_account_user_id_provider_key" ON "user_oauth_account"("user_id", "provider");

-- AddForeignKey
ALTER TABLE "user_password" ADD CONSTRAINT "user_password_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_auth"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_oauth_account" ADD CONSTRAINT "user_oauth_account_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Checks Prisma can't express.
ALTER TABLE "user_password" ADD CONSTRAINT "user_password_hash_not_blank" CHECK (btrim("password_hash") <> '');
ALTER TABLE "user_oauth_account" ADD CONSTRAINT "user_oauth_account_subject_length" CHECK (char_length("provider_subject") BETWEEN 1 AND 255);
