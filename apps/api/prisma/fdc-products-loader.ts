/**
 * Loads USDA FoodData Central downloads into the local copy (fdc_product and
 * its 1:0..1 tables), then refreshes the fdc_product_search view. Used by
 * `pnpm db:load-usda` (scripts/load-usda.ts) and the e2e tests.
 *
 * - Branded foods (loadFdcProducts): USDA's download keeps every version of a
 *   product (2.0M rows for ~443K barcodes), so only the newest version per
 *   barcode is kept, by available_date then fdc_id. Discontinued and non-US
 *   products are skipped. Nutrients aren't stored (fetched on import).
 * - Foundation and SR Legacy foods (loadFdcGenericFoods): generic foods such
 *   as "Bananas, raw", with their USDA food-group category, a serving from
 *   their household portions, and every nutrient per 100 g.
 *
 * Each dataset replaces only its own rows, so they can be reloaded separately.
 */
import {
  categoryKey,
  normalizeCategoryName,
} from "../src/catalog/categories/category-name.js";
import {
  chooseServingGrams,
  DEFAULT_GENERIC_SERVING_GRAMS,
  fdcBrandName,
  fdcServing,
  isKnownUnit,
  normalizeUnitName,
} from "../src/catalog/foods/usda/usda-food.mapper.js";
import { toGtin14 } from "../src/catalog/products/gtin.js";
import {
  type PrismaClient,
  UsdaDataType,
} from "../src/generated/prisma/client.js";
import { columnIndex, csvRows } from "./csv.js";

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
      // Only branded rows; Foundation / SR Legacy foods stay.
      await tx.$executeRaw`DELETE FROM fdc_product WHERE data_type = 'BRANDED'`;

      let batch: { version: Version; name: string }[] = [];
      const flush = async () => {
        if (batch.length === 0) return;
        const rows = batch;
        batch = [];
        await tx.$executeRaw`
          INSERT INTO fdc_product (fdc_id, food_name, data_type)
          SELECT id, name, 'BRANDED'
          FROM unnest(${rows.map((r) => r.version.fdcId)}::int[],
                      ${rows.map((r) => r.name)}::text[]) AS t(id, name)`;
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
  await analyze(prisma);
  return stats;
}

const analyze = (prisma: PrismaClient) =>
  prisma.$executeRawUnsafe(
    "ANALYZE fdc_product, fdc_product_brand, fdc_product_gtin, fdc_product_category, fdc_product_serving, fdc_product_nutrient, fdc_nutrient, fdc_product_search",
  );

// ------------------------------------------------- Foundation / SR Legacy

export type GenericDataType = Exclude<UsdaDataType, "BRANDED">;

/** food.csv data_type, and the file only that dataset's download contains. */
export const GENERIC_DATASETS: Record<
  GenericDataType,
  { dataType: string; marker: string; label: string }
> = {
  FOUNDATION: {
    dataType: "foundation_food",
    marker: "foundation_food.csv",
    label: "Foundation",
  },
  SR_LEGACY: {
    dataType: "sr_legacy_food",
    marker: "sr_legacy_food.csv",
    label: "SR Legacy",
  },
};

export const GENERIC_FILES = [
  "food.csv",
  "food_category.csv",
  "food_portion.csv",
  "food_nutrient.csv",
  "nutrient.csv",
] as const;

export type FdcGenericSource = Record<
  (typeof GENERIC_FILES)[number],
  () => CsvSource
>;

export interface FdcGenericLoadStats {
  products: number;
  withCategory: number;
  withPortion: number;
  nutrientAmounts: number;
}

/** Lab reference samples, not foods. */
const SKIPPED_CATEGORIES = new Set(["quality control materials"]);

async function readCsv<T extends string>(
  source: CsvSource,
  columns: readonly T[],
  onRow: (row: Record<T, string>) => void | Promise<void>,
): Promise<void> {
  let col: Record<T, number> | null = null;
  for await (const row of csvRows(source)) {
    if (!col) {
      col = columnIndex(row, columns);
      continue;
    }
    const record = {} as Record<T, string>;
    for (const name of columns) record[name] = row[col[name]] ?? "";
    await onRow(record);
  }
}

export async function loadFdcGenericFoods(
  prisma: PrismaClient,
  source: FdcGenericSource,
  dataType: GenericDataType,
  log: (message: string) => void = () => {},
): Promise<FdcGenericLoadStats> {
  const dataset = GENERIC_DATASETS[dataType];

  // USDA food groups ("Fruits and Fruit Juices") are USDA categories too;
  // add the ones we don't have yet.
  const groupNames = new Map<string, string>();
  await readCsv(source["food_category.csv"](), ["id", "description"], (r) => {
    const name = normalizeCategoryName(r.description);
    if (name) groupNames.set(r.id, name);
  });
  const known = new Set(
    (await prisma.category.findMany()).map((c) => categoryKey(c.categoryName)),
  );
  const missing = [...new Set(groupNames.values())].filter(
    (name) => !known.has(categoryKey(name)),
  );
  if (missing.length) {
    await prisma.category.createMany({
      data: missing.map((categoryName) => ({ categoryName })),
      skipDuplicates: true,
    });
  }
  const categoryIds = new Map(
    (await prisma.category.findMany()).map((c) => [
      categoryKey(c.categoryName),
      c.categoryId,
    ]),
  );

  const foods = new Map<number, { name: string; categoryId: string | null }>();
  const byName = new Map<string, number>();
  await readCsv(
    source["food.csv"](),
    ["fdc_id", "data_type", "description", "food_category_id"],
    (r) => {
      if (r.data_type !== dataset.dataType) return;
      const fdcId = Number(r.fdc_id);
      const name = r.description.replace(/\s+/g, " ").trim();
      if (!Number.isInteger(fdcId) || fdcId <= 0 || !name) return;
      const group = groupNames.get(r.food_category_id);
      if (group && SKIPPED_CATEGORIES.has(categoryKey(group))) return;
      // Foundation lists some foods more than once (e.g. several
      // "Strawberries, raw" analyses); keep the newest (highest fdc_id).
      const key = name.toLowerCase();
      const previous = byName.get(key);
      if (previous !== undefined) {
        if (previous > fdcId) return;
        foods.delete(previous);
      }
      byName.set(key, fdcId);
      foods.set(fdcId, {
        name,
        categoryId: group
          ? (categoryIds.get(categoryKey(group)) ?? null)
          : null,
      });
    },
  );

  const portions = new Map<number, Parameters<typeof chooseServingGrams>[0]>();
  await readCsv(
    source["food_portion.csv"](),
    ["fdc_id", "seq_num", "portion_description", "modifier", "gram_weight"],
    (r) => {
      const fdcId = Number(r.fdc_id);
      if (!foods.has(fdcId)) return;
      const list = portions.get(fdcId) ?? [];
      list.push({
        gramWeight: Number(r.gram_weight),
        sequenceNumber: r.seq_num ? Number(r.seq_num) : null,
        portionDescription: r.portion_description,
        modifier: r.modifier,
      });
      portions.set(fdcId, list);
    },
  );

  const nutrients = new Map<number, { name: string; unitName: string }>();
  await readCsv(source["nutrient.csv"](), ["id", "name", "unit_name"], (r) => {
    const id = Number(r.id);
    const name = r.name.trim();
    if (!Number.isInteger(id) || !name || !isKnownUnit(r.unit_name)) return;
    nutrients.set(id, { name, unitName: normalizeUnitName(r.unit_name) });
  });
  log(
    `  ${dataset.label}: ${foods.size} foods, ${portions.size} with portions`,
  );

  const stats: FdcGenericLoadStats = {
    products: foods.size,
    withCategory: [...foods.values()].filter((f) => f.categoryId).length,
    withPortion: 0,
    nutrientAmounts: 0,
  };

  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`
        DELETE FROM fdc_product WHERE data_type = ${dataType}::usda_data_type`;

      const nutrientRows = [...nutrients.entries()];
      await tx.$executeRaw`
        INSERT INTO fdc_nutrient (nutrient_id, nutrient_name, unit_name)
        SELECT * FROM unnest(${nutrientRows.map(([id]) => id)}::int[],
                             ${nutrientRows.map(([, n]) => n.name)}::text[],
                             ${nutrientRows.map(([, n]) => n.unitName)}::text[])
        ON CONFLICT (nutrient_id) DO UPDATE
          SET nutrient_name = EXCLUDED.nutrient_name,
              unit_name = EXCLUDED.unit_name`;

      const rows = [...foods.entries()];
      for (let i = 0; i < rows.length; i += BATCH_SIZE) {
        const batch = rows.slice(i, i + BATCH_SIZE);
        await tx.$executeRaw`
          INSERT INTO fdc_product (fdc_id, food_name, data_type)
          SELECT id, name, ${dataType}::usda_data_type
          FROM unnest(${batch.map(([id]) => id)}::int[],
                      ${batch.map(([, f]) => f.name)}::text[]) AS t(id, name)`;
        const categorized = batch.flatMap(([id, f]) =>
          f.categoryId ? [{ id, categoryId: f.categoryId }] : [],
        );
        if (categorized.length) {
          await tx.$executeRaw`
            INSERT INTO fdc_product_category (fdc_id, category_id)
            SELECT * FROM unnest(${categorized.map((c) => c.id)}::int[],
                                 ${categorized.map((c) => c.categoryId)}::uuid[])`;
        }
        const servings = batch.flatMap(([id]) => {
          const grams = chooseServingGrams(portions.get(id) ?? []);
          if (grams) stats.withPortion++;
          const serving = fdcServing(
            grams ?? DEFAULT_GENERIC_SERVING_GRAMS,
            "g",
          );
          return serving ? [{ id, ...serving }] : [];
        });
        await tx.$executeRaw`
          INSERT INTO fdc_product_serving (fdc_id, amount, unit_name)
          SELECT * FROM unnest(${servings.map((s) => s.id)}::int[],
                               ${servings.map((s) => s.amount)}::numeric[],
                               ${servings.map((s) => s.unitName)}::text[])`;
      }

      let batch: { fdcId: number; nutrientId: number; amount: string }[] = [];
      const flush = async () => {
        if (!batch.length) return;
        const pending = batch;
        batch = [];
        await tx.$executeRaw`
          INSERT INTO fdc_product_nutrient (fdc_id, nutrient_id, amount)
          SELECT * FROM unnest(${pending.map((r) => r.fdcId)}::int[],
                               ${pending.map((r) => r.nutrientId)}::int[],
                               ${pending.map((r) => r.amount)}::numeric[])
          ON CONFLICT DO NOTHING`;
        stats.nutrientAmounts += pending.length;
      };
      await readCsv(
        source["food_nutrient.csv"](),
        ["fdc_id", "nutrient_id", "amount"],
        async (r) => {
          const fdcId = Number(r.fdc_id);
          const nutrientId = Number(r.nutrient_id);
          const amount = Number(r.amount);
          if (!foods.has(fdcId) || !nutrients.has(nutrientId)) return;
          if (!r.amount.trim() || !Number.isFinite(amount) || amount < 0) {
            return;
          }
          if (amount >= 1e10) return; // DECIMAL(14,4)
          batch.push({ fdcId, nutrientId, amount: r.amount.trim() });
          if (batch.length >= BATCH_SIZE) await flush();
        },
      );
      await flush();
      await tx.$executeRawUnsafe(
        "REFRESH MATERIALIZED VIEW fdc_product_search",
      );
    },
    { timeout: 30 * 60 * 1000, maxWait: 60_000 },
  );
  await analyze(prisma);
  return stats;
}
