import { Injectable } from "@nestjs/common";

import { decimalToString } from "../../common/utils/decimal.js";
import { Prisma, UsdaDataType } from "../../generated/prisma/client.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import type { UsdaSearchResultDto } from "../foods/usda/dto/usda-search.dto.js";
import {
  mapFdcFood,
  type UsdaFoodImport,
} from "../foods/usda/usda-food.mapper.js";
import { barcodeCandidates, type BarcodeCandidateOptions } from "./gtin.js";

const PRODUCT_INCLUDE = {
  brand: true,
  gtin: true,
  category: { include: { category: true } },
  serving: true,
} as const;
type ProductRow = Prisma.FdcProductGetPayload<{
  include: typeof PRODUCT_INCLUDE;
}>;

/** Trigrams need 3 characters, so shorter words can't use the index. */
const MIN_INDEXED_WORD = 3;
const MAX_WORDS = 8;
const FUZZY_THRESHOLD = "0.4";

/**
 * Ranking bonus per USDA dataset: Foundation Foods first (USDA's current,
 * lab-analyzed data), then SR Legacy, then branded products. Every result
 * already contains all the query's words, so the bonus only reorders
 * relevant matches.
 */
export const DATASET_BONUS = {
  FOUNDATION: 1.5,
  SR_LEGACY: 0.5,
  BRANDED: 0,
} as const;
const RAW_BONUS = 0.25;

/**
 * A crude English stem, enough to match singular and plural: berries ->
 * berr, berry -> berr, tomatoes -> tomato, eggs -> egg.
 */
export function stem(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith("ies")) return word.slice(0, -3);
  if (word.endsWith("y")) return word.slice(0, -1);
  if (word.endsWith("oes")) return word.slice(0, -2);
  if (word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

/** strawberry -> strawberries, lemon -> lemons; plural words stay. */
export function plural(word: string): string {
  if (word.length <= 2 || word.endsWith("s")) return word;
  if (/[^aeiou]y$/.test(word)) return `${word.slice(0, -1)}ies`;
  return `${word}s`;
}

/** Lowercased, de-duplicated words (letters and digits). */
export function searchWords(text: string): string[] {
  const words = text.toLowerCase().match(/[\p{L}\p{N}%]+/gu) ?? [];
  return [...new Set(words)].slice(0, MAX_WORDS);
}

export interface ProductSearchPage {
  /** Exact matches (every word appears); a fuzzy search reports its hit count. */
  total: number;
  items: UsdaSearchResultDto[];
}

/** Which parts of the local copy `pnpm db:load-usda` has loaded. */
export interface LoadedDatasets {
  /** Branded Foods: products, brands and barcodes (~450 MB). */
  branded: boolean;
  /** Foundation Foods and/or SR Legacy: generic foods (~10 MB). */
  generic: boolean;
}

/**
 * The local copy of USDA FoodData Central (fdc_product*), loaded with
 * `pnpm db:load-usda`. Searching it costs no USDA API calls. Any of the
 * datasets may be loaded: generic foods alone fit a small database, and
 * branded products then come from the FDC API instead.
 */
@Injectable()
export class FdcProductsService {
  constructor(private readonly prisma: PrismaService) {}

  /** The datasets in the local copy (both false until it's loaded). */
  async loadedDatasets(): Promise<LoadedDatasets> {
    // fdc_product is indexed by data_type, so each EXISTS reads one row.
    const rows = await this.prisma.$queryRaw<LoadedDatasets[]>`
      SELECT
        EXISTS (SELECT 1 FROM fdc_product WHERE data_type = 'BRANDED') AS branded,
        EXISTS (
          SELECT 1 FROM fdc_product WHERE data_type IN ('FOUNDATION', 'SR_LEGACY')
        ) AS generic`;
    return {
      branded: rows[0]?.branded === true,
      generic: rows[0]?.generic === true,
    };
  }

  /**
   * Every query word must appear in the name or brand (trigram-indexed
   * substring match), ranked by word similarity. If nothing matches, falls
   * back to a fuzzy (typo-tolerant) trigram search for the first page,
   * unless `fuzzy` is false.
   */
  async search(
    text: string,
    limit: number,
    offset = 0,
    { fuzzy = true }: { fuzzy?: boolean } = {},
  ): Promise<ProductSearchPage> {
    const words = searchWords(text);
    // Stems match singular and plural ("strawberr" finds strawberry and
    // strawberries); short words can't use the trigram index.
    const stems = [...new Set(words.map(stem))].filter(
      (word) => word.length >= MIN_INDEXED_WORD,
    );
    if (stems.length === 0) return { total: 0, items: [] };
    const query = words.join(" ");
    const variants = [
      ...new Set([
        query,
        words.map(stem).join(" "),
        words.map(plural).join(" "),
      ]),
    ];
    const best = (column: Prisma.Sql) =>
      Prisma.sql`GREATEST(${Prisma.join(
        variants.map((v) => Prisma.sql`word_similarity(${v}, ${column})`),
      )})`;
    // Ranking, highest first:
    // - similarity to name + brand,
    // - to the name alone, so the product beats a brand that merely contains
    //   the word ("Sir Bananas" milk),
    // - how closely the name's first part (what USDA's generic names lead
    //   with) is the whole query: "Lemons, raw" beats "Lemon peel, raw" and
    //   "Avocados, raw" beats "Oil, avocado",
    // - a bonus by dataset (DATASET_BONUS): Foundation Foods first whenever
    //   one matches, then SR Legacy, then branded products; and a small one
    //   for raw foods ("Egg, whole, raw" before "Egg, yolk, dried").
    const RANK = Prisma.sql`
      ${best(Prisma.sql`s.search_text`)}
        + ${best(Prisma.sql`lower(p.food_name)`)}
        + GREATEST(${Prisma.join(
          variants.map(
            (v) =>
              Prisma.sql`similarity(${v}, split_part(lower(p.food_name), ',', 1))`,
          ),
        )})
        + CASE p.data_type
            WHEN 'FOUNDATION' THEN ${DATASET_BONUS.FOUNDATION}::real
            WHEN 'SR_LEGACY' THEN ${DATASET_BONUS.SR_LEGACY}::real
            ELSE 0::real
          END
        + CASE WHEN p.food_name ILIKE '%, raw%' THEN ${RAW_BONUS}::real ELSE 0::real END DESC,
      length(s.search_text), s.fdc_id`;

    const conditions = Prisma.join(
      stems.map((word) => Prisma.sql`s.search_text LIKE ${`%${word}%`}`),
      " AND ",
    );
    const exact = await this.prisma.$queryRaw<
      { fdc_id: number; total: bigint }[]
    >`
      SELECT s.fdc_id, count(*) OVER () AS total
      FROM fdc_product_search s
      JOIN fdc_product p ON p.fdc_id = s.fdc_id
      WHERE ${conditions}
      ORDER BY ${RANK}
      LIMIT ${limit} OFFSET ${offset}`;
    if (exact.length > 0) {
      return {
        total: Number(exact[0].total),
        items: await this.toResults(exact.map((row) => row.fdc_id)),
      };
    }
    if (offset > 0 || !fuzzy) return { total: 0, items: [] };

    // `%>`: word similarity of the query to the text >= the threshold,
    // lowered from pg_trgm's 0.6 so one or two typos still match.
    const similar = await this.prisma.$transaction(async (tx) => {
      // SET can't take a bind parameter; set_config(..., true) is SET LOCAL.
      await tx.$queryRaw`SELECT set_config('pg_trgm.word_similarity_threshold', ${FUZZY_THRESHOLD}, true)`;
      return tx.$queryRaw<{ fdc_id: number }[]>`
        SELECT s.fdc_id
        FROM fdc_product_search s
        JOIN fdc_product p ON p.fdc_id = s.fdc_id
        WHERE s.search_text %> ${query}
        ORDER BY ${RANK}
        LIMIT ${limit}`;
    });
    return {
      total: similar.length,
      items: await this.toResults(similar.map((row) => row.fdc_id)),
    };
  }

  /** Products whose barcode matches the scanned or printed code. */
  async findByBarcode(
    code: string,
    options?: BarcodeCandidateOptions,
  ): Promise<UsdaSearchResultDto[]> {
    const candidates = barcodeCandidates(code, options);
    if (candidates.length === 0) return [];
    const rows = await this.prisma.fdcProductGtin.findMany({
      where: { gtin: { in: candidates } },
      select: { fdcId: true, gtin: true },
    });
    // Keep the candidates' order: the code as scanned comes first.
    rows.sort(
      (a, b) => candidates.indexOf(a.gtin) - candidates.indexOf(b.gtin),
    );
    return this.toResults(rows.map((row) => row.fdcId));
  }

  /**
   * What to write when importing a product from the local copy instead of
   * calling USDA. Foundation / SR Legacy foods are complete (nutrients are
   * stored per 100 g and converted to the serving). Branded foods have no
   * nutrients here, so this is only used for them when no FDC API key is
   * configured.
   */
  async importPlan(fdcId: number): Promise<UsdaFoodImport | null> {
    const row = await this.prisma.fdcProduct.findUnique({
      where: { fdcId },
      include: {
        ...PRODUCT_INCLUDE,
        nutrients: { include: { nutrient: true } },
      },
    });
    if (!row) return null;
    if (row.dataType !== UsdaDataType.BRANDED) {
      return mapFdcFood({
        fdcId: row.fdcId,
        description: row.foodName,
        dataType: dataTypeLabel(row.dataType),
        foodCategory: row.category?.category.categoryName ?? null,
        servingSize: row.serving ? Number(row.serving.amount) : null,
        servingSizeUnit: row.serving?.unitName ?? null,
        foodNutrients: row.nutrients.map((entry) => ({
          amount: Number(entry.amount),
          nutrient: {
            name: entry.nutrient.nutrientName,
            unitName: entry.nutrient.unitName,
          },
        })),
      });
    }
    return {
      fdcId: row.fdcId,
      dataType: row.dataType,
      foodName: row.foodName,
      gtin: row.gtin?.gtin ?? null,
      brandName: row.brand?.brandName ?? null,
      categoryName: row.category?.category.categoryName ?? null,
      serving: row.serving
        ? {
            amount: decimalToString(row.serving.amount, 3),
            unitName: row.serving.unitName,
          }
        : null,
      nutrients: [],
    };
  }

  /** Loads products in the given order and marks already-imported ones. */
  private async toResults(fdcIds: number[]): Promise<UsdaSearchResultDto[]> {
    if (fdcIds.length === 0) return [];
    const [rows, imported] = await Promise.all([
      this.prisma.fdcProduct.findMany({
        where: { fdcId: { in: fdcIds } },
        include: PRODUCT_INCLUDE,
      }),
      this.prisma.usdaFood.findMany({
        where: { fdcId: { in: fdcIds } },
        select: { fdcId: true, foodId: true },
      }),
    ]);
    const byId = new Map(rows.map((row) => [row.fdcId, row]));
    const foodIds = new Map(imported.map((row) => [row.fdcId, row.foodId]));
    return fdcIds.flatMap((fdcId) => {
      const row = byId.get(fdcId);
      return row ? [toSearchResult(row, foodIds.get(fdcId) ?? null)] : [];
    });
  }
}

function toSearchResult(
  row: ProductRow,
  foodId: string | null,
): UsdaSearchResultDto {
  return {
    fdcId: row.fdcId,
    dataType: row.dataType,
    foodName: row.foodName,
    brandName: row.brand?.brandName ?? null,
    categoryName: row.category?.category.categoryName ?? null,
    servingSize: row.serving ? decimalToString(row.serving.amount, 3) : null,
    servingSizeUnit: row.serving?.unitName ?? null,
    householdServing: null,
    foodId,
  };
}

/** The FDC API's dataType spelling, as mapFdcFood expects it. */
function dataTypeLabel(dataType: UsdaDataType): string {
  return {
    [UsdaDataType.BRANDED]: "Branded",
    [UsdaDataType.FOUNDATION]: "Foundation",
    [UsdaDataType.SR_LEGACY]: "SR Legacy",
  }[dataType];
}
