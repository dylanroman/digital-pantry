/**
 * Loads USDA FoodData Central downloads into the local copy (fdc_product*)
 * used for fuzzy search, barcode lookup and receipt matching.
 *
 *   pnpm db:load-usda <download> [<download> ...]
 *
 * Each <download> is a CSV zip from https://fdc.nal.usda.gov/download-datasets
 * (or a directory with its CSV files). The dataset is detected from the files:
 *   - Branded Foods      (branded_food.csv)    ~450 MB, ~2 minutes
 *   - Foundation Foods   (foundation_food.csv) ~4 MB
 *   - SR Legacy          (sr_legacy_food.csv)  ~6 MB
 * Re-running replaces that dataset's previous rows in one transaction.
 */
import "dotenv/config";

import { execFileSync, spawn } from "node:child_process";
import { createReadStream, existsSync, readdirSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";

import { PrismaPg } from "@prisma/adapter-pg";

import {
  type FdcGenericSource,
  GENERIC_DATASETS,
  GENERIC_FILES,
  type GenericDataType,
  loadFdcGenericFoods,
  loadFdcProducts,
} from "../prisma/fdc-products-loader.js";
import { PrismaClient } from "../src/generated/prisma/client.js";

/** Opens one CSV file of a download (zip or directory). */
function opener(path: string) {
  const isZip = statSync(path).isFile();
  // Zip entries are listed with their folder; match on the file name.
  const entries = isZip
    ? execFileSync("unzip", ["-Z1", path], { encoding: "utf8" })
        .split("\n")
        .map((name) => name.trim())
        .filter(Boolean)
    : readdirSync(path);
  const entry = (file: string) =>
    entries.find((name) => basename(name) === file);
  const has = (file: string) => entry(file) !== undefined;
  const open = (file: string) => () => {
    if (!isZip) return createReadStream(join(path, file));
    // unzip treats the name as a pattern; escape wildcard characters.
    const name = entry(file)!.replace(/[[\]*?]/g, "\\$&");
    const unzip = spawn("unzip", ["-p", path, name], {
      stdio: ["ignore", "pipe", "inherit"],
    });
    return unzip.stdout;
  };
  return { has, open };
}

async function main(): Promise<void> {
  const inputs = process.argv.slice(2);
  if (inputs.length === 0) {
    console.error(
      "Usage: pnpm db:load-usda <FoodData Central CSV zip or directory> [...]",
    );
    process.exit(1);
  }
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });

  try {
    for (const input of inputs) {
      const path = resolve(input);
      if (!existsSync(path)) throw new Error(`${path} does not exist`);
      const { has, open } = opener(path);
      const started = Date.now();
      const seconds = () => Math.round((Date.now() - started) / 1000);

      if (has("branded_food.csv")) {
        console.log(`Loading USDA Branded Foods from ${path}`);
        const stats = await loadFdcProducts(
          prisma,
          { brandedFood: open("branded_food.csv"), food: open("food.csv") },
          console.log,
        );
        console.log(
          `Loaded ${stats.products} branded products (${stats.withBarcode} with barcodes, ${stats.withBrand} with brands, ${stats.withCategory} with categories, ${stats.withServing} with serving sizes) in ${seconds()}s`,
        );
        continue;
      }

      const dataType = (
        Object.keys(GENERIC_DATASETS) as GenericDataType[]
      ).find((type) => has(GENERIC_DATASETS[type].marker));
      if (!dataType) {
        throw new Error(
          `${path} isn't a Branded, Foundation or SR Legacy CSV download`,
        );
      }
      const { label } = GENERIC_DATASETS[dataType];
      const missing = GENERIC_FILES.filter((file) => !has(file));
      if (missing.length) {
        throw new Error(
          `This ${label} download is missing ${missing.join(", ")}. Some USDA releases are incomplete; use an earlier release.`,
        );
      }
      console.log(`Loading USDA ${label} foods from ${path}`);
      const source = {} as FdcGenericSource;
      for (const file of GENERIC_FILES) source[file] = open(file);
      const stats = await loadFdcGenericFoods(
        prisma,
        source,
        dataType,
        console.log,
      );
      console.log(
        `Loaded ${stats.products} ${label} foods (${stats.withCategory} with categories, ${stats.withPortion} with a household serving, ${stats.nutrientAmounts} nutrient amounts) in ${seconds()}s`,
      );
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
