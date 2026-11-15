import { Injectable } from "@nestjs/common";

import { decimalToString } from "../../common/utils/decimal";
import { Prisma } from "../../generated/prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import type { UsdaSearchResultDto } from "../foods/usda/dto/usda-search.dto";
import type { UsdaFoodImport } from "../foods/usda/usda-food.mapper";
import { barcodeCandidates, type BarcodeCandidateOptions } from "./gtin";

const PRODUCT_INCLUDE = {
  brand: true,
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

/**
 * The local copy of USDA FoodData Central branded foods (fdc_product*),
 * loaded with `pnpm db:load-usda`. Searching it costs no USDA API calls.
 */
@Injectable()
export class FdcProductsService {
  constructor(private readonly prisma: PrismaService) {}

  /** True once `pnpm db:load-usda` has filled the search view. */
  async isLoaded(): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<{ loaded: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM fdc_product_search) AS loaded`;
    return rows[0]?.loaded === true;
  }

  /**
   * Every query word must appear in the name or brand (trigram-indexed
   * substring match), ranked by word similarity. If nothing matches, falls
   * back to a fuzzy (typo-tolerant) trigram search for the first page.
   */
  async search(
    text: string,
    limit: number,
    offset = 0,
  ): Promise<ProductSearchPage> {
    const words = searchWords(text);
    const indexed = words.filter((word) => word.length >= MIN_INDEXED_WORD);
    if (indexed.length === 0) return { total: 0, items: [] };
    const query = words.join(" ");
    // Name + brand similarity, plus name similarity so the product itself
    // outranks a brand that merely contains the word ("Sir Bananas" milk).
    const RANK = Prisma.sql`
      word_similarity(${query}, s.search_text)
        + word_similarity(${query}, lower(p.food_name)) DESC,
      length(s.search_text), s.fdc_id`;

    const conditions = Prisma.join(
      indexed.map((word) => Prisma.sql`s.search_text LIKE ${`%${word}%`}`),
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
    if (offset > 0) return { total: 0, items: [] };

    // `%>`: word similarity of the query to the text >= the threshold,
    // lowered from pg_trgm's 0.6 so one or two typos still match.
    const fuzzy = await this.prisma.$transaction(async (tx) => {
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
      total: fuzzy.length,
      items: await this.toResults(fuzzy.map((row) => row.fdc_id)),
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
   * What to write when importing a product without calling USDA (used when
   * no FDC API key is configured). The bulk file has no per-serving
   * nutrients in this table, so none are imported.
   */
  async importPlan(fdcId: number): Promise<UsdaFoodImport | null> {
    const row = await this.prisma.fdcProduct.findUnique({
      where: { fdcId },
      include: PRODUCT_INCLUDE,
    });
    if (!row) return null;
    return {
      fdcId: row.fdcId,
      foodName: row.foodName,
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
    foodName: row.foodName,
    brandName: row.brand?.brandName ?? null,
    categoryName: row.category?.category.categoryName ?? null,
    servingSize: row.serving ? decimalToString(row.serving.amount, 3) : null,
    servingSizeUnit: row.serving?.unitName ?? null,
    householdServing: null,
    foodId,
  };
}
