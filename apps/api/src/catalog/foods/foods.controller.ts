import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from "@nestjs/swagger";

import type { AuthenticatedUser } from "../../common/decorators/current-user.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Paginated } from "../../common/dto/pagination.dto";
import { ParseUuidPipe } from "../../common/pipes/parse-uuid.pipe";
import {
  ApiEnvelopeResponse,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from "../../common/swagger/api-responses.decorator";
import {
  CreateFoodDto,
  ListFoodsQueryDto,
  UpdateFoodDto,
} from "./dto/food-input.dto";
import { FoodDetailDto, FoodSummaryDto } from "./dto/food.dto";
import { FoodsService } from "./foods.service";

@ApiTags("Foods")
@ApiBearerAuth()
@ApiErrorResponses(HttpStatus.UNAUTHORIZED, HttpStatus.BAD_REQUEST)
@Controller("foods")
export class FoodsController {
  constructor(private readonly foods: FoodsService) {}

  @Get()
  @ApiOperation({
    summary:
      "Search USDA foods and the user-defined foods visible to the caller",
  })
  @ApiPaginatedResponse(FoodSummaryDto)
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListFoodsQueryDto,
  ): Promise<Paginated<FoodSummaryDto>> {
    return this.foods.list(user.userId, query);
  }

  @Post()
  @ApiOperation({ summary: "Create a user-defined food owned by the caller" })
  @ApiEnvelopeResponse(FoodDetailDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateFoodDto,
  ): Promise<FoodDetailDto> {
    return this.foods.create(user.userId, dto);
  }

  @Get(":foodId")
  @ApiOperation({ summary: "Get a food with its nutrients" })
  @ApiParam({ name: "foodId", format: "uuid" })
  @ApiEnvelopeResponse(FoodDetailDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param("foodId", ParseUuidPipe) foodId: string,
  ): Promise<FoodDetailDto> {
    return this.foods.get(user.userId, foodId);
  }

  @Patch(":foodId")
  @ApiOperation({ summary: "Update a user-defined food (creator only)" })
  @ApiParam({ name: "foodId", format: "uuid" })
  @ApiEnvelopeResponse(FoodDetailDto)
  @ApiErrorResponses(HttpStatus.FORBIDDEN, HttpStatus.NOT_FOUND)
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param("foodId", ParseUuidPipe) foodId: string,
    @Body() dto: UpdateFoodDto,
  ): Promise<FoodDetailDto> {
    return this.foods.update(user.userId, foodId, dto);
  }

  @Delete(":foodId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: "Delete a user-defined food (creator only, not while in a pantry)",
  })
  @ApiParam({ name: "foodId", format: "uuid" })
  @ApiNoContentResponse({ description: "Food deleted" })
  @ApiErrorResponses(
    HttpStatus.FORBIDDEN,
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
  )
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param("foodId", ParseUuidPipe) foodId: string,
  ): Promise<void> {
    return this.foods.remove(user.userId, foodId);
  }
}
