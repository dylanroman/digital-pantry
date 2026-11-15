import { Injectable } from "@nestjs/common";

import { Paginated } from "../../../common/dto/pagination.dto";
import { PrismaService } from "../../../prisma/prisma.service";
import {
  USDA_SEARCH_MAX_PAGE,
  type UsdaSearchQueryDto,
  type UsdaSearchResultDto,
} from "./dto/usda-search.dto";
import { FdcClient } from "./fdc.client";
import type { FdcSearchResult } from "./fdc.types";
import { fdcBrandName, fdcCategoryName, fdcServing } from "./usda-food.mapper";
import { toUsdaHttpError } from "./usda-errors";

/** Search results are cached per API instance to spare the FDC rate limit. */
export const USDA_SEARCH_CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_ENTRIES = 200;

/** Searches USDA FoodData Central branded foods (for "Add food" search). */
@Injectable()
export class UsdaSearchService {
  private readonly cache = new Map<
    string,
    { expires: number; value: FdcSearchResult }
  >();

  constructor(
    private readonly prisma: PrismaService,
    private readonly fdc: FdcClient,
  ) {}

  async search(
    query: UsdaSearchQueryDto,
  ): Promise<Paginated<UsdaSearchResultDto>> {
    const result = await this.fetch(query);

    // Mark hits that are already imported (not cached: imports change).
    const fdcIds = result.foods.map((food) => food.fdcId);
    const local = await this.prisma.usdaFood.findMany({
      where: { fdcId: { in: fdcIds } },
      select: { fdcId: true, foodId: true },
    });
    const localByFdcId = new Map(local.map((row) => [row.fdcId, row.foodId]));

    const items: UsdaSearchResultDto[] = result.foods.map((food) => {
      const serving = fdcServing(food.servingSize, food.servingSizeUnit);
      return {
        fdcId: food.fdcId,
        foodName: food.description.trim(),
        brandName: fdcBrandName(food),
        categoryName: fdcCategoryName(food),
        servingSize: serving?.amount ?? null,
        servingSizeUnit: serving?.unitName ?? null,
        householdServing: food.householdServingFullText?.trim() || null,
        foodId: localByFdcId.get(food.fdcId) ?? null,
      };
    });

    // Only the first USDA_SEARCH_MAX_PAGE pages are reachable.
    const reachable = Math.min(
      result.totalHits,
      USDA_SEARCH_MAX_PAGE * query.pageSize,
    );
    return Paginated.of(items, reachable, query);
  }

  private async fetch(query: UsdaSearchQueryDto): Promise<FdcSearchResult> {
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
