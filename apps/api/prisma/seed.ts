import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../src/generated/prisma/client.js";
import { seedCatalog } from "./seed-catalog.js";

/** `pnpm db:seed` — loads the sample food catalog (units, brands, nutrients, foods). */
async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });
  try {
    await seedCatalog(prisma);
    const [units, brands, nutrients, foods] = await Promise.all([
      prisma.unit.count(),
      prisma.brand.count(),
      prisma.nutrient.count(),
      prisma.food.count(),
    ]);
    console.log(
      `Seed complete: ${units} units, ${brands} brands, ${nutrients} nutrients, ${foods} foods`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
