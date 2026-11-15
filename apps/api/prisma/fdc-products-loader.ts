/**
 * Loads USDA FoodData Central branded foods into fdc_product and its 1:0..1
 * tables, then refreshes the fdc_product_search view. Used by
 * `pnpm db:load-usda` (scripts/load-usda-branded.ts) and the e2e tests.
 *
 * USDA's download keeps every version of a product (2.0M rows for ~443K
 * barcodes), so only the newest version per barcode is kept, by
 * available_date then fdc_id. Discontinued and non-US products are skipped.
 */
import {
  categoryKey,
  normalizeCategoryName,
} from "../src/catalog/categories/category-name";
import {
  fdcBrandName,
  fdcServing,
} from "../src/catalog/foods/usda/usda-food.mapper";
import { toGtin14 } from "../src/catalog/products/gtin";
import type { PrismaClient } from "../src/generated/prisma/client";
import { columnIndex, csvRows } from "./csv";

type CsvSource = AsyncIterable<Buffer | string>;

export interface FdcBulkSource {
  /** branded_food.csv */
  brandedFood: () => CsvSource;
  /** food.csv (opened after branded_food.csv has been read) */
  food: () => CsvSource;
}

export interface FdcLoadStats {
  brandedRows: number;
  products: number;
  withBrand: number;
  withBarcode: number;
  withCategory: number;
  withServing: number;
}

interface Version {
  fdcId: number;
  date: string;
  discontinued: boolean;
  gtin: string | null;
  brandName: string | null;
  categoryName: string | null;
  serving: { amount: string; unitName: string } | null;
}

const BRANDED_COLUMNS = [
  "fdc_id",
  "brand_owner",
  "brand_name",
  "gtin_upc",
  "serving_size",
  "serving_size_unit",
  "branded_food_category",
  "modified_date",
  "available_date",
  "market_country",
  "discontinued_date",
] as const;
const FOOD_COLUMNS = ["fdc_id", "data_type", "description"] as const;
const US_MARKETS = new Set(["", "united states", "us", "usa"]);
const BATCH_SIZE = 5_000;

const isNewer = (a: Version, b: Version) =>
  a.date !== b.date ? a.date > b.date : a.fdcId > b.fdcId;

export async function loadFdcProducts(
  prisma: PrismaClient,
  source: FdcBulkSource,
  log: (message: string) => void = () => {},
): Promise<FdcLoadStats> {
  const categories = new Map(
    (await prisma.category.findMany()).map((c) => [
      categoryKey(c.categoryName),
      c.categoryId,
    ]),
  );

  // Pass 1: newest version of each product (keyed by barcode).
  const newest = new Map<string, Version>();
  let brandedRows = 0;
  let col: Record<(typeof BRANDED_COLUMNS)[number], number> | null = null;
  for await (const row of csvRows(source.brandedFood())) {
    if (!col) {
      col = columnIndex(row, BRANDED_COLUMNS);
      continue;
    }
    brandedRows++;
    if (brandedRows % 500_000 === 0) log(`  read ${brandedRows} branded rows`);
    const fdcId = Number(row[col.fdc_id]);
    if (!Number.isInteger(fdcId) || fdcId <= 0) continue;
    if (!US_MARKETS.has(row[col.market_country].trim().toLowerCase())) continue;

    const gtin = toGtin14(row[col.gtin_upc]);
    const servingSize = Number(row[col.serving_size]);
    const version: Version = {
      fdcId,
      date: row[col.available_date] || row[col.modified_date] || "",
      discontinued: row[col.discontinued_date].trim() !== "",
      gtin,
      brandName: fdcBrandName({
        brandName: row[col.brand_name],
        brandOwner: row[col.brand_owner],
      }),
      categoryName: normalizeCategoryName(row[col.branded_food_category]),
      serving: row[col.serving_size].trim()
        ? fdcServing(servingSize, row[col.serving_size_unit])
        : null,
    };
    const key = gtin ?? `fdc:${fdcId}`;
    const current = newest.get(key);
    if (!current || isNewer(version, current)) newest.set(key, version);
  }
  const keep = new Map<number, Version>();
  for (const version of newest.values()) {
    if (!version.discontinued) keep.set(version.fdcId, version);
  }
  newest.clear();
  log(`  ${brandedRows} branded rows -> ${keep.size} current products`);

  // Pass 2: names from food.csv, written in batches in one transaction.
  const stats: FdcLoadStats = {
    brandedRows,
    products: 0,
    withBrand: 0,
    withBarcode: 0,
    withCategory: 0,
    withServing: 0,
  };
  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe("TRUNCATE TABLE fdc_product CASCADE");

      let batch: { version: Version; name: string }[] = [];
      const flush = async () => {
        if (batch.length === 0) return;
        const rows = batch;
        batch = [];
        await tx.$executeRaw`
          INSERT INTO fdc_product (fdc_id, food_name)
          SELECT * FROM unnest(${rows.map((r) => r.version.fdcId)}::int[],
                               ${rows.map((r) => r.name)}::text[])`;
        const brands = rows.filter((r) => r.version.brandName);
        if (brands.length) {
          await tx.$executeRaw`
            INSERT INTO fdc_product_brand (fdc_id, brand_name)
            SELECT * FROM unnest(${brands.map((r) => r.version.fdcId)}::int[],
                                 ${brands.map((r) => r.version.brandName)}::text[])`;
        }
        const gtins = rows.filter((r) => r.version.gtin);
        if (gtins.length) {
          await tx.$executeRaw`
            INSERT INTO fdc_product_gtin (fdc_id, gtin)
            SELECT * FROM unnest(${gtins.map((r) => r.version.fdcId)}::int[],
                                 ${gtins.map((r) => r.version.gtin)}::text[])`;
        }
        const categorized = rows.flatMap((r) => {
          const id = r.version.categoryName
            ? categories.get(categoryKey(r.version.categoryName))
            : undefined;
          return id ? [{ fdcId: r.version.fdcId, categoryId: id }] : [];
        });
        if (categorized.length) {
          await tx.$executeRaw`
            INSERT INTO fdc_product_category (fdc_id, category_id)
            SELECT * FROM unnest(${categorized.map((r) => r.fdcId)}::int[],
                                 ${categorized.map((r) => r.categoryId)}::uuid[])`;
        }
        const servings = rows.filter((r) => r.version.serving);
        if (servings.length) {
          await tx.$executeRaw`
            INSERT INTO fdc_product_serving (fdc_id, amount, unit_name)
            SELECT * FROM unnest(${servings.map((r) => r.version.fdcId)}::int[],
                                 ${servings.map((r) => r.version.serving!.amount)}::numeric[],
                                 ${servings.map((r) => r.version.serving!.unitName)}::text[])`;
        }
        stats.products += rows.length;
        stats.withBrand += brands.length;
        stats.withBarcode += gtins.length;
        stats.withCategory += categorized.length;
        stats.withServing += servings.length;
        if (stats.products % 100_000 < BATCH_SIZE) {
          log(`  wrote ${stats.products} products`);
        }
      };

      let foodCol: Record<(typeof FOOD_COLUMNS)[number], number> | null = null;
      for await (const row of csvRows(source.food())) {
        if (!foodCol) {
          foodCol = columnIndex(row, FOOD_COLUMNS);
          continue;
        }
        if (row[foodCol.data_type] !== "branded_food") continue;
        const version = keep.get(Number(row[foodCol.fdc_id]));
        if (!version) continue;
        keep.delete(version.fdcId); // ignore repeated rows
        const name = row[foodCol.description].replace(/\s+/g, " ").trim();
        if (!name) continue;
        batch.push({ version, name });
        if (batch.length >= BATCH_SIZE) await flush();
      }
      await flush();
      await tx.$executeRawUnsafe(
        "REFRESH MATERIALIZED VIEW fdc_product_search",
      );
    },
    { timeout: 60 * 60 * 1000, maxWait: 60_000 },
  );
  await prisma.$executeRawUnsafe(
    "ANALYZE fdc_product, fdc_product_brand, fdc_product_gtin, fdc_product_category, fdc_product_serving, fdc_product_search",
  );
  return stats;
}
