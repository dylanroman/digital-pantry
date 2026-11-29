import { Controller, Get, HttpStatus, Param, Query } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from "@nestjs/swagger";

import type { AuthenticatedUser } from "../common/decorators/current-user.decorator.js";
import { CurrentUser } from "../common/decorators/current-user.decorator.js";
import { Paginated } from "../common/dto/pagination.dto.js";
import { ParseUuidPipe } from "../common/pipes/parse-uuid.pipe.js";
import {
  ApiEnvelopeResponse,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from "../common/swagger/api-responses.decorator.js";
import { CatalogService } from "./catalog.service.js";
import {
  ListBrandsQueryDto,
  ListCategoriesQueryDto,
  ListNutrientsQueryDto,
  ListUnitsQueryDto,
} from "./dto/catalog-query.dto.js";
import {
  BrandDetailDto,
  BrandDto,
  CategoryDto,
  NutrientDto,
  UnitDto,
} from "./dto/catalog.dto.js";

@ApiTags("Catalog")
@ApiBearerAuth()
@ApiErrorResponses(HttpStatus.UNAUTHORIZED, HttpStatus.BAD_REQUEST)
@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get("brands")
  @ApiOperation({ summary: "Search and list brands" })
  @ApiPaginatedResponse(BrandDto)
  listBrands(@Query() query: ListBrandsQueryDto): Promise<Paginated<BrandDto>> {
    return this.catalog.listBrands(query);
  }

  @Get("brands/:brandId")
  @ApiOperation({ summary: "Get a brand" })
  @ApiParam({ name: "brandId", format: "uuid" })
  @ApiEnvelopeResponse(BrandDetailDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  getBrand(
    @CurrentUser() user: AuthenticatedUser,
    @Param("brandId", ParseUuidPipe) brandId: string,
  ): Promise<BrandDetailDto> {
    return this.catalog.getBrand(user.userId, brandId);
  }

  @Get("nutrients")
  @ApiOperation({ summary: "Search and list nutrients" })
  @ApiPaginatedResponse(NutrientDto)
  listNutrients(
    @Query() query: ListNutrientsQueryDto,
  ): Promise<Paginated<NutrientDto>> {
    return this.catalog.listNutrients(query);
  }

  @Get("nutrients/:nutrientId")
  @ApiOperation({ summary: "Get a nutrient" })
  @ApiParam({ name: "nutrientId", format: "uuid" })
  @ApiEnvelopeResponse(NutrientDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  getNutrient(
    @Param("nutrientId", ParseUuidPipe) nutrientId: string,
  ): Promise<NutrientDto> {
    return this.catalog.getNutrient(nutrientId);
  }

  @Get("categories")
  @ApiOperation({
    summary: "Search and list USDA FoodData Central branded-food categories",
  })
  @ApiPaginatedResponse(CategoryDto)
  listCategories(
    @Query() query: ListCategoriesQueryDto,
  ): Promise<Paginated<CategoryDto>> {
    return this.catalog.listCategories(query);
  }

  @Get("categories/:categoryId")
  @ApiOperation({ summary: "Get a category" })
  @ApiParam({ name: "categoryId", format: "uuid" })
  @ApiEnvelopeResponse(CategoryDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  getCategory(
    @Param("categoryId", ParseUuidPipe) categoryId: string,
  ): Promise<CategoryDto> {
    return this.catalog.getCategory(categoryId);
  }

  @Get("units")
  @ApiOperation({ summary: "Search and list units" })
  @ApiPaginatedResponse(UnitDto)
  listUnits(@Query() query: ListUnitsQueryDto): Promise<Paginated<UnitDto>> {
    return this.catalog.listUnits(query);
  }

  @Get("units/:unitId")
  @ApiOperation({ summary: "Get a unit" })
  @ApiParam({ name: "unitId", format: "uuid" })
  @ApiEnvelopeResponse(UnitDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  getUnit(@Param("unitId", ParseUuidPipe) unitId: string): Promise<UnitDto> {
    return this.catalog.getUnit(unitId);
  }
}
