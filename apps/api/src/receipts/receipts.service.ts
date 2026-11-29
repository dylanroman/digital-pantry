import { Injectable } from "@nestjs/common";

import {
  FOOD_SUMMARY_INCLUDE,
  type FoodSummaryRow,
  toFoodSummaryDto,
} from "../catalog/foods/dto/food.dto.js";
import { visibleFoodWhere } from "../catalog/foods/food-access.js";
import type { UsdaSearchResultDto } from "../catalog/foods/usda/dto/usda-search.dto.js";
import {
  FdcProductsService,
  searchWords,
} from "../catalog/products/fdc-products.service.js";
import {
  FoodSourceType,
  type Prisma,
  UsdaDataType,
} from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import type {
  MatchReason,
  ReceiptCandidateDto,
  ReceiptLineDto,
  ReceiptLineMatchDto,
} from "./dto/receipt-match.dto.js";
import { expandReceiptText, receiptLineKey } from "./receipt-text.js";

const MAX_CANDIDATES = 5;
const CATALOG_CANDIDATES = 3;
const SEARCH_CANDIDATES = 3;
/** Lines matched at once (each runs a few queries). */
const CONCURRENCY = 4;

/** Which parts of the local USDA copy receipt lines can be matched against. */
interface LocalCopy {
  /** Printed barcodes (Branded Foods loaded). */
  barcodes: boolean;
  /** Name search (any dataset loaded). */
  search: boolean;
}

/**
 * Suggests foods for receipt lines. In order: matches people confirmed
 * before (receipt_line_match), a printed barcode, foods already in the
 * catalog, then the local USDA copy (fdc_product). Only the local copy is
 * searched, never the FDC API, so a long receipt can't use up its rate limit.
 */
@Injectable()
export class ReceiptsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly products: FdcProductsService,
  ) {}

  async match(
    userId: string,
    lines: ReceiptLineDto[],
  ): Promise<ReceiptLineMatchDto[]> {
    const loaded = await this.products.loadedDatasets();
    const local: LocalCopy = {
      barcodes: loaded.branded,
      search: loaded.branded || loaded.generic,
    };
    const results = new Array<ReceiptLineMatchDto>(lines.length);
    let next = 0;
    const worker = async () => {
      while (next < lines.length) {
        const index = next++;
        results[index] = await this.matchLine(userId, lines[index], local);
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, lines.length) }, worker),
    );
    return results;
  }

  private async matchLine(
    userId: string,
    line: ReceiptLineDto,
    local: LocalCopy,
  ): Promise<ReceiptLineMatchDto> {
    const expanded = expandReceiptText(line.text);
    const key = receiptLineKey(line.text);
    const candidates = new CandidateList();

    if (key) {
      for (const food of await this.remembered(userId, key)) {
        candidates.addFood(food, "remembered");
      }
    }
    if (line.code && local.barcodes) {
      for (const hit of await this.products.findByBarcode(line.code, {
        missingCheckDigit: true,
      })) {
        candidates.addProduct(hit, "barcode");
      }
    }
    if (expanded) {
      // Catalog foods and USDA search hits compete on the same score: the
      // share of the line's words found in the name and brand. Ties go to
      // Foundation Foods, then SR Legacy, then the rest; then to catalog
      // foods (already imported).
      const words = searchWords(expanded);
      const scored = [
        ...(await this.catalog(userId, expanded)).map((food) => ({
          score: wordScore(
            words,
            `${food.foodName} ${food.foodBrand?.brand.brandName ?? ""}`,
          ),
          priority: datasetPriority(food.usdaFood?.dataType),
          add: () => candidates.addFood(food, "catalog"),
        })),
        ...(local.search
          ? (await this.products.search(expanded, SEARCH_CANDIDATES * 3)).items
          : []
        ).map((hit) => ({
          score: wordScore(words, `${hit.foodName} ${hit.brandName ?? ""}`),
          priority: datasetPriority(hit.dataType),
          add: () => candidates.addProduct(hit, "search"),
        })),
      ];
      // Stable sort, so the catalog's order before search hits is kept.
      scored.sort((a, b) => b.score - a.score || a.priority - b.priority);
      for (const entry of scored) entry.add();
    }
    return { text: line.text, expanded, candidates: candidates.list() };
  }

  /**
   * Foods this line was confirmed as: the user's own choices first (newest
   * first), then USDA foods other users chose (most popular first). Other
   * users' custom foods are never suggested.
   */
  private async remembered(
    userId: string,
    lineKey: string,
  ): Promise<FoodSummaryRow[]> {
    const rows = await this.prisma.receiptLineMatch.findMany({
      where: {
        lineKey,
        OR: [{ userId }, { food: { sourceType: FoodSourceType.USDA_BRANDED } }],
        food: visibleFoodWhere(userId),
      },
      include: { food: { include: FOOD_SUMMARY_INCLUDE } },
      orderBy: { confirmedAt: "desc" },
      take: 100,
    });
    const mine = rows.filter((row) => row.userId === userId);
    const votes = new Map<string, { food: FoodSummaryRow; count: number }>();
    for (const row of rows) {
      if (row.userId === userId) continue;
      const entry = votes.get(row.foodId) ?? { food: row.food, count: 0 };
      entry.count++;
      votes.set(row.foodId, entry);
    }
    const popular = [...votes.values()]
      .sort((a, b) => b.count - a.count)
      .map((entry) => entry.food);
    return [...mine.map((row) => row.food), ...popular];
  }

  /**
   * Visible foods whose name or brand shares words with the line, ranked by
   * the share of words they contain (at least half).
   */
  private async catalog(
    userId: string,
    expanded: string,
  ): Promise<FoodSummaryRow[]> {
    const words = searchWords(expanded).filter((word) => word.length >= 3);
    if (words.length === 0) return [];
    const anyWord: Prisma.FoodWhereInput[] = words.flatMap((word) => [
      { foodName: { contains: word, mode: "insensitive" } },
      {
        foodBrand: {
          brand: { brandName: { contains: word, mode: "insensitive" } },
        },
      },
    ]);
    const foods = await this.prisma.food.findMany({
      where: { AND: [visibleFoodWhere(userId), { OR: anyWord }] },
      include: FOOD_SUMMARY_INCLUDE,
      take: 50,
    });
    return foods
      .map((food) => {
        const text = `${food.foodName} ${food.foodBrand?.brand.brandName ?? ""}`;
        return {
          food,
          score: wordScore(words, text),
          length: text.length,
        };
      })
      .filter((entry) => entry.score >= 0.5)
      .sort((a, b) => b.score - a.score || a.length - b.length)
      .slice(0, CATALOG_CANDIDATES)
      .map((entry) => entry.food);
  }
}

/** Foundation Foods first, then SR Legacy, then branded and custom foods. */
function datasetPriority(dataType: UsdaDataType | null | undefined): number {
  if (dataType === UsdaDataType.FOUNDATION) return 0;
  if (dataType === UsdaDataType.SR_LEGACY) return 1;
  return 2;
}

/** Share of `words` (3+ letters) that appear in `text`. */
function wordScore(words: string[], text: string): number {
  const long = words.filter((word) => word.length >= 3);
  if (long.length === 0) return 0;
  const lower = text.toLowerCase();
  return long.filter((word) => lower.includes(word)).length / long.length;
}

/**
 * Ordered, de-duplicated candidates: by foodId or fdcId, and by name +
 * brand, since USDA lists each package size of a product separately.
 */
function nameKey(name: string, brand: string | null | undefined): string {
  return `name:${name.toLowerCase()}|${(brand ?? "").toLowerCase()}`;
}

class CandidateList {
  private readonly items: ReceiptCandidateDto[] = [];
  private readonly seen = new Set<string>();

  addFood(row: FoodSummaryRow, reason: MatchReason): void {
    const food = toFoodSummaryDto(row);
    this.push(
      {
        foodId: food.foodId,
        fdcId: food.fdcId,
        sourceType: food.sourceType,
        usdaDataType: food.usdaDataType,
        foodName: food.foodName,
        brandName: food.brand?.brandName ?? null,
        categoryName: food.category?.categoryName ?? null,
        servingSize: food.servingSize,
        servingSizeUnit: food.servingSizeUnit?.unitName ?? null,
        reason,
      },
      [
        `food:${food.foodId}`,
        ...(food.fdcId ? [`fdc:${food.fdcId}`] : []),
        nameKey(food.foodName, food.brand?.brandName),
      ],
    );
  }

  addProduct(hit: UsdaSearchResultDto, reason: MatchReason): void {
    this.push(
      {
        foodId: hit.foodId,
        fdcId: hit.fdcId,
        sourceType: FoodSourceType.USDA_BRANDED,
        usdaDataType: hit.dataType,
        foodName: hit.foodName,
        brandName: hit.brandName,
        categoryName: hit.categoryName,
        servingSize: hit.servingSize,
        servingSizeUnit: hit.servingSizeUnit,
        reason,
      },
      [
        `fdc:${hit.fdcId}`,
        ...(hit.foodId ? [`food:${hit.foodId}`] : []),
        nameKey(hit.foodName, hit.brandName),
      ],
    );
  }

  list(): ReceiptCandidateDto[] {
    return this.items.slice(0, MAX_CANDIDATES);
  }

  private push(candidate: ReceiptCandidateDto, keys: string[]): void {
    if (keys.some((key) => this.seen.has(key))) return;
    keys.forEach((key) => this.seen.add(key));
    this.items.push(candidate);
  }
}
