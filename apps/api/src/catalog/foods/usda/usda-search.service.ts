import { Injectable } from "@nestjs/common";

import { Paginated } from "../../../common/dto/pagination.dto";
import { PrismaService } from "../../../prisma/prisma.service";
import { FdcProductsService } from "../../products/fdc-products.service";
import { barcodeCandidates, toGtin14 } from "../../products/gtin";
import {
  USDA_SEARCH_MAX_PAGE,
  type UsdaSearchQueryDto,
  type UsdaSearchResultDto,
} from "./dto/usda-search.dto";
import { FdcClient } from "./fdc.client";
import type { FdcSearchFood, FdcSearchResult } from "./fdc.types";
import { UsdaDataType } from "../../../generated/prisma/client";
import {
  fdcBrandName,
  fdcCategoryName,
  fdcServing,
  toUsdaDataType,
} from "./usda-food.mapper";
import { toUsdaHttpError } from "./usda-errors";

/** Search results are cached per API instance to spare the FDC rate limit. */
export const USDA_SEARCH_CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_ENTRIES = 200;

/**
 * Searches USDA FoodData Central branded foods (for "Add food" search and
 * barcode lookup). Uses the local copy (fdc_product, `pnpm db:load-usda`)
 * when it's loaded, and the live FDC API otherwise.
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

    if (await this.products.isLoaded()) {
      const page = await this.products.search(
        query.query,
        query.pageSize,
        (query.page - 1) * query.pageSize,
      );
      return Paginated.of(page.items, reachable(page.total), query);
    }

    const result = await this.fetch(query);
    const items = await this.toResults(result.foods);
    return Paginated.of(items, reachable(result.totalHits), query);
  }

  /**
   * Products with this barcode (UPC-A, UPC-E, EAN-8/13 or GTIN-14). Usually
   * one; empty if USDA doesn't have it.
   */
  async findByBarcode(code: string): Promise<UsdaSearchResultDto[]> {
    if (await this.products.isLoaded()) {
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
