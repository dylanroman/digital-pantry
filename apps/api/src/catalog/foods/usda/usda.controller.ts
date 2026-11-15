import { Controller, Get, HttpStatus, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle, ThrottlerGuard } from "@nestjs/throttler";

import { Paginated } from "../../../common/dto/pagination.dto";
import {
  ApiErrorResponses,
  ApiPaginatedResponse,
} from "../../../common/swagger/api-responses.decorator";
import { UsdaSearchQueryDto, UsdaSearchResultDto } from "./dto/usda-search.dto";
import { UsdaSearchService } from "./usda-search.service";

/** Limit per client so one user can't burn through the FDC API key. */
export const USDA_SEARCH_RATE_LIMIT = { limit: 30, ttl: 60_000 };

@ApiTags("USDA")
@ApiBearerAuth()
@ApiErrorResponses(HttpStatus.UNAUTHORIZED, HttpStatus.BAD_REQUEST)
@Controller("usda")
export class UsdaController {
  constructor(private readonly search: UsdaSearchService) {}

  @Get("foods")
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: USDA_SEARCH_RATE_LIMIT })
  @ApiOperation({
    summary:
      "Search USDA FoodData Central branded foods. Add one to a pantry with POST /pantries/:pantryId/foods { fdcId }.",
  })
  @ApiPaginatedResponse(UsdaSearchResultDto)
  @ApiErrorResponses(
    HttpStatus.TOO_MANY_REQUESTS,
    HttpStatus.BAD_GATEWAY,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  searchFoods(
    @Query() query: UsdaSearchQueryDto,
  ): Promise<Paginated<UsdaSearchResultDto>> {
    return this.search.search(query);
  }
}
