import { Injectable } from "@nestjs/common";

import { Paginated } from "../../../common/dto/pagination.dto.js";
import { PrismaService } from "../../../prisma/prisma.service.js";
import { FdcProductsService } from "../../products/fdc-products.service.js";
import { barcodeCandidates, toGtin14 } from "../../products/gtin.js";
import {
  USDA_SEARCH_MAX_PAGE,
  type UsdaSearchQueryDto,
  type UsdaSearchResultDto,
} from "./dto/usda-search.dto.js";
import { FdcClient } from "./fdc.client.js";
import type { FdcSearchFood, FdcSearchResult } from "./fdc.types.js";
import { UsdaDataType } from "../../../generated/prisma/client.js";
import {
  fdcBrandName,
  fdcCategoryName,
  fdcServing,
  toUsdaDataType,
} from "./usda-food.mapper.js";
import { toUsdaHttpError } from "./usda-errors.js";

/** Search results are cached per API instance to spare the FDC rate limit. */
export const USDA_SEARCH_CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_ENTRIES = 200;

/**
 * With only generic foods in the local copy, at most this many of them lead
 * the live branded results: enough for "Bananas, raw" to come first without
 * pushing the products people buy off the first page.
 */
export const GENERIC_LEAD = 5;

/**
 * Searches USDA FoodData Central (for "Add food" search and barcode lookup).
 * The local copy (fdc_product, `pnpm db:load-usda`) answers whatever it has
 * loaded, and the live FDC API the rest:
 * - Branded Foods loaded: everything is local.
 * - Only generic foods (Foundation / SR Legacy) loaded: generic matches come
 *   first, then live branded results; barcodes are looked up live.
 * - Nothing loaded: everything is live.
 */
@Injectable()
export class UsdaSearchService {
  private readonly cache = new Map<
    string,
    { expires: number; value: FdcSearchResult }
  >();

  constructor(
    private readonly prisma: PrismaService,
    private readonly fdc: FdcClient,
    private readonly products: FdcProductsService,
  ) {}

  async search(
    query: UsdaSearchQueryDto,
  ): Promise<Paginated<UsdaSearchResultDto>> {
    // Only the first USDA_SEARCH_MAX_PAGE pages are reachable.
    const reachable = (total: number) =>
      Math.min(total, USDA_SEARCH_MAX_PAGE * query.pageSize);

    const loaded = await this.products.loadedDatasets();
    if (loaded.branded) {
      const page = await this.products.search(
        query.query,
        query.pageSize,
        (query.page - 1) * query.pageSize,
      );
      return Paginated.of(page.items, reachable(page.total), query);
    }
    if (loaded.generic) {
      const { items, total } = await this.genericThenLive(query);
      return Paginated.of(items, reachable(total), query);
    }

    const result = await this.fetch(query);
    const items = await this.toResults(result.foods);
    return Paginated.of(items, reachable(result.totalHits), query);
  }

  /**
   * One page of [local generic matches..., live branded results...], as if
   * they were one list, so "Load more" neither skips nor repeats a result.
   * Generic foods need every word to match (no fuzzy fallback), so a brand
   * name like "cheerios" doesn't lead with unrelated generic foods.
   */
  private async genericThenLive(
    query: UsdaSearchQueryDto,
  ): Promise<{ items: UsdaSearchResultDto[]; total: number }> {
    const { pageSize } = query;
    const leads = (
      await this.products.search(query.query, GENERIC_LEAD, 0, {
        fuzzy: false,
      })
    ).items;
    const offset = (query.page - 1) * pageSize;
    const items = leads.slice(offset, offset + pageSize);

    // Where this page starts in the live results, and how many it needs.
    const start = Math.max(0, offset - leads.length);
    const needed = pageSize - items.length;
    let live: { foods: FdcSearchFood[]; total: number };
    try {
      live = await this.fetchRange(query.query, start, needed, pageSize);
    } catch (error) {
      // Generic foods still answer when USDA is down or has no API key.
      if (items.length === 0) throw error;
      return { items, total: leads.length };
    }
    items.push(...(await this.toResults(live.foods)));
    return { items, total: leads.length + live.total };
  }

  /**
   * `count` live results from position `start` (0-based), fetched as FDC
   * pages of `pageSize`; a range across two pages fetches both (cached).
   * With `count` 0, it still fetches one page for the total.
   */
  private async fetchRange(
    text: string,
    start: number,
    count: number,
    pageSize: number,
  ): Promise<{ foods: FdcSearchFood[]; total: number }> {
    const page = Math.floor(start / pageSize) + 1;
    const first = await this.fetch({ query: text, page, pageSize });
    let foods = first.foods.slice(start % pageSize);
    if (foods.length < count && page * pageSize < first.totalHits) {
      const next = await this.fetch({ query: text, page: page + 1, pageSize });
      foods = foods.concat(next.foods);
    }
    return { foods: foods.slice(0, count), total: first.totalHits };
  }

  /**
   * Products with this barcode (UPC-A, UPC-E, EAN-8/13 or GTIN-14). Usually
   * one; empty if USDA doesn't have it. Only branded products have barcodes.
   */
  async findByBarcode(code: string): Promise<UsdaSearchResultDto[]> {
    if ((await this.products.loadedDatasets()).branded) {
      return this.products.findByBarcode(code);
    }
    // FDC's search matches barcodes too; keep only exact barcode hits.
    const candidates = new Set(barcodeCandidates(code));
    if (candidates.size === 0) return [];
    const digits = code.replace(/\D/g, "");
    const result = await this.fetch({ query: digits, page: 1, pageSize: 25 });
    const hits = result.foods.filter((food) => {
      const gtin = food.gtinUpc ? toGtin14(food.gtinUpc) : null;
      return gtin !== null && candidates.has(gtin);
    });
    return this.toResults(hits);
  }

  private async toResults(
    foods: FdcSearchFood[],
  ): Promise<UsdaSearchResultDto[]> {
    // Mark hits that are already imported (not cached: imports change).
    const fdcIds = foods.map((food) => food.fdcId);
    const local = await this.prisma.usdaFood.findMany({
      where: { fdcId: { in: fdcIds } },
      select: { fdcId: true, foodId: true },
    });
    const localByFdcId = new Map(local.map((row) => [row.fdcId, row.foodId]));

    return foods.map((food) => {
      const serving = fdcServing(food.servingSize, food.servingSizeUnit);
      return {
        fdcId: food.fdcId,
        dataType: toUsdaDataType(food.dataType) ?? UsdaDataType.BRANDED,
        foodName: food.description.trim(),
        brandName: fdcBrandName(food),
        categoryName: fdcCategoryName(food),
        servingSize: serving?.amount ?? null,
        servingSizeUnit: serving?.unitName ?? null,
        householdServing: food.householdServingFullText?.trim() || null,
        foodId: localByFdcId.get(food.fdcId) ?? null,
      };
    });
  }

  private async fetch(
    query: Pick<UsdaSearchQueryDto, "query" | "page" | "pageSize">,
  ): Promise<FdcSearchResult> {
    const key = `${query.query.toLowerCase()}|${query.page}|${query.pageSize}`;
    const now = Date.now();
    const cached = this.cache.get(key);
    if (cached && cached.expires > now) return cached.value;

    let value: FdcSearchResult;
    try {
      value = await this.fdc.searchFoods(
        query.query,
        query.page,
        query.pageSize,
      );
    } catch (error) {
      throw toUsdaHttpError(
        error,
        "Searching USDA FoodData Central is not configured",
      );
    }

    this.cache.delete(key);
    this.cache.set(key, { expires: now + USDA_SEARCH_CACHE_TTL_MS, value });
    while (this.cache.size > CACHE_MAX_ENTRIES) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined) break;
      this.cache.delete(oldest);
    }
    return value;
  }
}
