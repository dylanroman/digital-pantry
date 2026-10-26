import "dotenv/config";
import { defineConfig } from "prisma/config";

// Prisma 7 no longer reads .env automatically; dotenv loads it above.
// DATABASE_URL may be absent during `prisma generate` (e.g. on a fresh
// install or in CI), which does not need a connection.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: process.env.DATABASE_URL ?? "",
  },
});
