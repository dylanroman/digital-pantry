/**
 * Loads USDA FoodData Central's Branded Foods download into the local copy
 * (fdc_product*) used for fuzzy search, barcode lookup and receipt matching.
 *
 *   pnpm db:load-usda <FoodData_Central_branded_food_csv_<date>.zip | directory>
 *
 * Download the zip from https://fdc.nal.usda.gov/download-datasets ("Branded"
 * CSV). A directory must contain branded_food.csv and food.csv. Re-running
 * replaces the previous copy in one transaction (searches wait meanwhile).
 */
import "dotenv/config";

import { spawn } from "node:child_process";
import { createReadStream, existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

import { PrismaPg } from "@prisma/adapter-pg";

import { loadFdcProducts } from "../prisma/fdc-products-loader";
import { PrismaClient } from "../src/generated/prisma/client";

function fromZip(zip: string, file: string) {
  const unzip = spawn("unzip", ["-p", zip, `*/${file}`], {
    stdio: ["ignore", "pipe", "inherit"],
  });
  unzip.on("error", (error) => {
    console.error(`Could not run unzip: ${error.message}`);
    process.exit(1);
  });
  return unzip.stdout;
}

async function main(): Promise<void> {
  const input = process.argv[2];
  if (!input) {
    console.error(
      "Usage: pnpm db:load-usda <FoodData_Central_branded_food_csv_<date>.zip | directory>",
    );
    process.exit(1);
  }
  const path = resolve(input);
  if (!existsSync(path)) throw new Error(`${path} does not exist`);
  const isZip = statSync(path).isFile();
  const open = (file: string) => () =>
    isZip ? fromZip(path, file) : createReadStream(join(path, file));

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });
  const started = Date.now();
  try {
    console.log(`Loading USDA branded foods from ${path}`);
    const stats = await loadFdcProducts(
      prisma,
      { brandedFood: open("branded_food.csv"), food: open("food.csv") },
      console.log,
    );
    console.log(
      `Loaded ${stats.products} products (${stats.withBarcode} with barcodes, ${stats.withBrand} with brands, ${stats.withCategory} with categories, ${stats.withServing} with serving sizes) in ${Math.round((Date.now() - started) / 1000)}s`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
