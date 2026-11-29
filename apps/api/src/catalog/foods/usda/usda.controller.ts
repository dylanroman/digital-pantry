import {
  Controller,
  Get,
  HttpStatus,
  Param,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from "@nestjs/swagger";

import {
  RateLimit,
  RateLimitGuard,
} from "../../../common/rate-limit/rate-limit.js";
import { Paginated } from "../../../common/dto/pagination.dto.js";
import {
  ApiEnvelopeResponse,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from "../../../common/swagger/api-responses.decorator.js";
import { BarcodePipe } from "./barcode.pipe.js";
import {
  UsdaSearchQueryDto,
  UsdaSearchResultDto,
} from "./dto/usda-search.dto.js";
import { UsdaSearchService } from "./usda-search.service.js";

/** Limit per client so one user can't burn through the FDC API key. */
export const USDA_SEARCH_RATE_LIMIT = { limit: 30, ttl: 60_000 };

@ApiTags("USDA")
@ApiBearerAuth()
@ApiErrorResponses(HttpStatus.UNAUTHORIZED, HttpStatus.BAD_REQUEST)
@Controller("usda")
export class UsdaController {
  constructor(private readonly search: UsdaSearchService) {}

  @Get("foods")
  @UseGuards(RateLimitGuard)
  @RateLimit(USDA_SEARCH_RATE_LIMIT)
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

  @Get("foods/barcode/:code")
  @UseGuards(RateLimitGuard)
  @RateLimit(USDA_SEARCH_RATE_LIMIT)
  @ApiOperation({
    summary:
      "Find USDA branded foods by barcode (UPC-A, UPC-E, EAN-8, EAN-13 or GTIN-14). Usually one result; empty if USDA doesn't have it.",
  })
  @ApiParam({ name: "code", example: "016000275263" })
  @ApiEnvelopeResponse(UsdaSearchResultDto, { isArray: true })
  @ApiErrorResponses(
    HttpStatus.TOO_MANY_REQUESTS,
    HttpStatus.BAD_GATEWAY,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  findByBarcode(
    @Param("code", BarcodePipe) code: string,
  ): Promise<UsdaSearchResultDto[]> {
    return this.search.findByBarcode(code);
  }
}
