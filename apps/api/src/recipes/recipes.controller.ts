import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from "@nestjs/swagger";

import type { AuthenticatedUser } from "../common/decorators/current-user.decorator.js";
import { CurrentUser } from "../common/decorators/current-user.decorator.js";
import { Paginated } from "../common/dto/pagination.dto.js";
import { ParseUuidPipe } from "../common/pipes/parse-uuid.pipe.js";
import { RateLimit, RateLimitGuard } from "../common/rate-limit/rate-limit.js";
import {
  ApiEnvelopeResponse,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from "../common/swagger/api-responses.decorator.js";
import {
  AddedGroceriesDto,
  ListRecipesQueryDto,
  RateRecipeDto,
  RecipeDetailDto,
  RecipeQueryDto,
  RecipeRatingDto,
  RecipeSummaryDto,
  RecommendedRecipeDto,
  RecommendRecipesQueryDto,
  ReportRecipeDto,
} from "./dto/recipe.dto.js";
import { RecipesService } from "./recipes.service.js";

/** A report can hide a recipe, so nobody can report many at once. */
const REPORT_LIMIT = { limit: 10, ttl: 60 * 60_000 };

@ApiTags("Recipes")
@ApiBearerAuth()
@ApiErrorResponses(
  HttpStatus.UNAUTHORIZED,
  HttpStatus.BAD_REQUEST,
  HttpStatus.NOT_FOUND,
)
@Controller()
export class RecipesController {
  constructor(private readonly recipes: RecipesService) {}

  @Get("recipes")
  @ApiOperation({
    summary:
      "List recipes. With pantryId, the ones it has the most ingredients for come first",
  })
  @ApiPaginatedResponse(RecipeSummaryDto)
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListRecipesQueryDto,
  ): Promise<Paginated<RecipeSummaryDto>> {
    return this.recipes.list(user.userId, query);
  }

  @Get("recipes/:recipeId")
  @ApiOperation({ summary: "Get a recipe, with what a pantry has of it" })
  @ApiParam({ name: "recipeId", format: "uuid" })
  @ApiEnvelopeResponse(RecipeDetailDto)
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param("recipeId", ParseUuidPipe) recipeId: string,
    @Query() query: RecipeQueryDto,
  ): Promise<RecipeDetailDto> {
    return this.recipes.get(user.userId, recipeId, query.pantryId);
  }

  @Post("recipes/:recipeId/rating")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Rate a recipe, or change your rating" })
  @ApiParam({ name: "recipeId", format: "uuid" })
  @ApiEnvelopeResponse(RecipeRatingDto)
  rate(
    @CurrentUser() user: AuthenticatedUser,
    @Param("recipeId", ParseUuidPipe) recipeId: string,
    @Body() dto: RateRecipeDto,
  ): Promise<RecipeRatingDto> {
    return this.recipes.rate(user.userId, recipeId, dto.stars);
  }

  @Delete("recipes/:recipeId/rating")
  @ApiOperation({ summary: "Take your rating back" })
  @ApiParam({ name: "recipeId", format: "uuid" })
  @ApiEnvelopeResponse(RecipeRatingDto)
  unrate(
    @CurrentUser() user: AuthenticatedUser,
    @Param("recipeId", ParseUuidPipe) recipeId: string,
  ): Promise<RecipeRatingDto> {
    return this.recipes.unrate(user.userId, recipeId);
  }

  @Post("recipes/:recipeId/reports")
  @UseGuards(RateLimitGuard)
  @RateLimit(REPORT_LIMIT)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      "Report a recipe. Safety and copyright reports hide it until it has been looked at",
  })
  @ApiParam({ name: "recipeId", format: "uuid" })
  @ApiNoContentResponse({ description: "Reported" })
  @ApiErrorResponses(HttpStatus.TOO_MANY_REQUESTS)
  report(
    @CurrentUser() user: AuthenticatedUser,
    @Param("recipeId", ParseUuidPipe) recipeId: string,
    @Body() dto: ReportRecipeDto,
  ): Promise<void> {
    return this.recipes.report(user.userId, recipeId, dto.reason);
  }

  @Get("pantries/:pantryId/recipes/recommended")
  @ApiOperation({
    summary: "Recommend recipes for what's in a pantry (any member)",
  })
  @ApiParam({ name: "pantryId", format: "uuid" })
  @ApiEnvelopeResponse(RecommendedRecipeDto, { isArray: true })
  recommend(
    @CurrentUser() user: AuthenticatedUser,
    @Param("pantryId", ParseUuidPipe) pantryId: string,
    @Query() query: RecommendRecipesQueryDto,
  ): Promise<RecommendedRecipeDto[]> {
    return this.recipes.recommend(user.userId, pantryId, query);
  }

  @Post("pantries/:pantryId/recipes/:recipeId/groceries")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "Put the ingredients a pantry is missing on its grocery list (any member)",
  })
  @ApiParam({ name: "pantryId", format: "uuid" })
  @ApiParam({ name: "recipeId", format: "uuid" })
  @ApiEnvelopeResponse(AddedGroceriesDto)
  addMissing(
    @CurrentUser() user: AuthenticatedUser,
    @Param("pantryId", ParseUuidPipe) pantryId: string,
    @Param("recipeId", ParseUuidPipe) recipeId: string,
  ): Promise<AddedGroceriesDto> {
    return this.recipes.addMissing(user.userId, recipeId, pantryId);
  }
}
