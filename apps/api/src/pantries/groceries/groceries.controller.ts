import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Query,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from "@nestjs/swagger";

import type { AuthenticatedUser } from "../../common/decorators/current-user.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import {
  Paginated,
  PaginationQueryDto,
} from "../../common/dto/pagination.dto.js";
import { ParseUuidPipe } from "../../common/pipes/parse-uuid.pipe.js";
import {
  ApiEnvelopeResponse,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from "../../common/swagger/api-responses.decorator.js";
import {
  GroceryIngredientDto,
  GroceryItemDto,
  UpdateGroceryItemDto,
} from "./dto/grocery-item.dto.js";
import { GroceriesService } from "./groceries.service.js";

@ApiTags("Grocery list")
@ApiBearerAuth()
@ApiErrorResponses(HttpStatus.UNAUTHORIZED, HttpStatus.BAD_REQUEST)
@Controller()
export class GroceriesController {
  constructor(private readonly groceries: GroceriesService) {}

  @Get("grocery-items")
  @ApiOperation({
    summary:
      "List the grocery lists of every pantry the caller owns or belongs to, sorted by pantry, then food",
  })
  @ApiPaginatedResponse(GroceryItemDto)
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PaginationQueryDto,
  ): Promise<Paginated<GroceryItemDto>> {
    return this.groceries.list(user.userId, query);
  }

  @Patch("pantries/:pantryId/grocery-items/:foodId")
  @ApiOperation({ summary: "Tick an item off, or untick it (any member)" })
  @ApiParam({ name: "pantryId", format: "uuid" })
  @ApiParam({ name: "foodId", format: "uuid" })
  @ApiEnvelopeResponse(GroceryItemDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param("pantryId", ParseUuidPipe) pantryId: string,
    @Param("foodId", ParseUuidPipe) foodId: string,
    @Body() dto: UpdateGroceryItemDto,
  ): Promise<GroceryItemDto> {
    return this.groceries.update(user.userId, pantryId, foodId, dto);
  }

  @Delete("pantries/:pantryId/grocery-items/:foodId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Take an item off the grocery list (any member)" })
  @ApiParam({ name: "pantryId", format: "uuid" })
  @ApiParam({ name: "foodId", format: "uuid" })
  @ApiNoContentResponse({ description: "Item taken off the list" })
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param("pantryId", ParseUuidPipe) pantryId: string,
    @Param("foodId", ParseUuidPipe) foodId: string,
  ): Promise<void> {
    return this.groceries.remove(user.userId, pantryId, foodId);
  }

  @Get("grocery-ingredients")
  @ApiOperation({
    summary:
      "List ingredients that recipes need, on the grocery lists of every pantry the caller owns or belongs to",
  })
  @ApiPaginatedResponse(GroceryIngredientDto)
  listIngredients(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PaginationQueryDto,
  ): Promise<Paginated<GroceryIngredientDto>> {
    return this.groceries.listIngredients(user.userId, query);
  }

  @Patch("pantries/:pantryId/grocery-ingredients/:ingredientId")
  @ApiOperation({
    summary: "Tick an ingredient off, or untick it (any member)",
  })
  @ApiParam({ name: "pantryId", format: "uuid" })
  @ApiParam({ name: "ingredientId", format: "uuid" })
  @ApiEnvelopeResponse(GroceryIngredientDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  updateIngredient(
    @CurrentUser() user: AuthenticatedUser,
    @Param("pantryId", ParseUuidPipe) pantryId: string,
    @Param("ingredientId", ParseUuidPipe) ingredientId: string,
    @Body() dto: UpdateGroceryItemDto,
  ): Promise<GroceryIngredientDto> {
    return this.groceries.updateIngredient(
      user.userId,
      pantryId,
      ingredientId,
      dto,
    );
  }

  @Delete("pantries/:pantryId/grocery-ingredients/:ingredientId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: "Take an ingredient off the grocery list (any member)",
  })
  @ApiParam({ name: "pantryId", format: "uuid" })
  @ApiParam({ name: "ingredientId", format: "uuid" })
  @ApiNoContentResponse({ description: "Ingredient taken off the list" })
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  removeIngredient(
    @CurrentUser() user: AuthenticatedUser,
    @Param("pantryId", ParseUuidPipe) pantryId: string,
    @Param("ingredientId", ParseUuidPipe) ingredientId: string,
  ): Promise<void> {
    return this.groceries.removeIngredient(user.userId, pantryId, ingredientId);
  }

  @Delete("pantries/:pantryId/grocery-items")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Empty a pantry's grocery list (any member)" })
  @ApiParam({ name: "pantryId", format: "uuid" })
  @ApiNoContentResponse({ description: "The list is empty" })
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  removeAll(
    @CurrentUser() user: AuthenticatedUser,
    @Param("pantryId", ParseUuidPipe) pantryId: string,
  ): Promise<void> {
    return this.groceries.removeAll(user.userId, pantryId);
  }
}
