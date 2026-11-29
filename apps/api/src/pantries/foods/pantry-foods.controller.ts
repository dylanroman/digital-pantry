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

import type { AuthenticatedUser } from "../../common/decorators/current-user.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { Paginated } from "../../common/dto/pagination.dto.js";
import { BarcodePipe } from "../../catalog/foods/usda/barcode.pipe.js";
import { ParseUuidPipe } from "../../common/pipes/parse-uuid.pipe.js";
import {
  ApiEnvelopeResponse,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from "../../common/swagger/api-responses.decorator.js";
import {
  AddPantryFoodDto,
  BulkAddPantryFoodsDto,
  ConsumePantryFoodDto,
  ConsumeResultDto,
  ListPantryFoodsQueryDto,
  PantryFoodDto,
  UpdatePantryFoodDto,
} from "./dto/pantry-food.dto.js";
import { PantryFoodsService } from "./pantry-foods.service.js";

@ApiTags("Pantry foods")
@ApiBearerAuth()
@ApiParam({ name: "pantryId", format: "uuid" })
@ApiErrorResponses(
  HttpStatus.UNAUTHORIZED,
  HttpStatus.BAD_REQUEST,
  HttpStatus.NOT_FOUND,
)
@Controller("pantries/:pantryId/foods")
export class PantryFoodsController {
  constructor(private readonly foods: PantryFoodsService) {}

  @Get()
  @ApiOperation({ summary: "List foods in a pantry (any member)" })
  @ApiPaginatedResponse(PantryFoodDto)
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Param("pantryId", ParseUuidPipe) pantryId: string,
    @Query() query: ListPantryFoodsQueryDto,
  ): Promise<Paginated<PantryFoodDto>> {
    return this.foods.list(user.userId, pantryId, query);
  }

  @Get("barcode/:code")
  @ApiOperation({
    summary:
      "Find pantry items by a package's barcode (UPC-A, UPC-E, EAN-8, EAN-13 or GTIN-14), e.g. to use one up or remove it. Any member.",
  })
  @ApiParam({ name: "code", example: "016000275263" })
  @ApiEnvelopeResponse(PantryFoodDto, { isArray: true })
  findByBarcode(
    @CurrentUser() user: AuthenticatedUser,
    @Param("pantryId", ParseUuidPipe) pantryId: string,
    @Param("code", BarcodePipe) code: string,
  ): Promise<PantryFoodDto[]> {
    return this.foods.findByBarcode(user.userId, pantryId, code);
  }

  @Post("bulk")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "Add several foods at once (e.g. from a receipt). Amounts are added to foods already in the pantry. Any member.",
  })
  @ApiEnvelopeResponse(PantryFoodDto, { isArray: true })
  @ApiErrorResponses(
    HttpStatus.UNPROCESSABLE_ENTITY,
    HttpStatus.BAD_GATEWAY,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  addMany(
    @CurrentUser() user: AuthenticatedUser,
    @Param("pantryId", ParseUuidPipe) pantryId: string,
    @Body() dto: BulkAddPantryFoodsDto,
  ): Promise<PantryFoodDto[]> {
    return this.foods.addMany(user.userId, pantryId, dto);
  }

  @Post()
  @ApiOperation({
    summary:
      "Add a food to a pantry by foodId, or by USDA fdcId (looked up locally, imported from USDA if missing). Any member.",
  })
  @ApiEnvelopeResponse(PantryFoodDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(
    HttpStatus.CONFLICT,
    HttpStatus.UNPROCESSABLE_ENTITY,
    HttpStatus.BAD_GATEWAY,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  add(
    @CurrentUser() user: AuthenticatedUser,
    @Param("pantryId", ParseUuidPipe) pantryId: string,
    @Body() dto: AddPantryFoodDto,
  ): Promise<PantryFoodDto> {
    return this.foods.add(user.userId, pantryId, dto);
  }

  @Get(":foodId")
  @ApiOperation({ summary: "Get one food in a pantry (any member)" })
  @ApiParam({ name: "foodId", format: "uuid" })
  @ApiEnvelopeResponse(PantryFoodDto)
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param("pantryId", ParseUuidPipe) pantryId: string,
    @Param("foodId", ParseUuidPipe) foodId: string,
  ): Promise<PantryFoodDto> {
    return this.foods.get(user.userId, pantryId, foodId);
  }

  @Patch(":foodId")
  @ApiOperation({
    summary:
      "Update the quantity and/or note of a food in a pantry (any member)",
  })
  @ApiParam({ name: "foodId", format: "uuid" })
  @ApiEnvelopeResponse(PantryFoodDto)
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param("pantryId", ParseUuidPipe) pantryId: string,
    @Param("foodId", ParseUuidPipe) foodId: string,
    @Body() dto: UpdatePantryFoodDto,
  ): Promise<PantryFoodDto> {
    return this.foods.update(user.userId, pantryId, foodId, dto);
  }

  @Delete(":foodId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Remove a food from a pantry (any member)" })
  @ApiParam({ name: "foodId", format: "uuid" })
  @ApiNoContentResponse({ description: "Food removed from the pantry" })
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param("pantryId", ParseUuidPipe) pantryId: string,
    @Param("foodId", ParseUuidPipe) foodId: string,
  ): Promise<void> {
    return this.foods.remove(user.userId, pantryId, foodId);
  }

  @Post(":foodId/consume")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "Subtract an amount; the food is removed when it reaches 0 (any member)",
  })
  @ApiParam({ name: "foodId", format: "uuid" })
  @ApiEnvelopeResponse(ConsumeResultDto)
  @ApiErrorResponses(HttpStatus.CONFLICT)
  consume(
    @CurrentUser() user: AuthenticatedUser,
    @Param("pantryId", ParseUuidPipe) pantryId: string,
    @Param("foodId", ParseUuidPipe) foodId: string,
    @Body() dto: ConsumePantryFoodDto,
  ): Promise<ConsumeResultDto> {
    return this.foods.consume(user.userId, pantryId, foodId, dto);
  }
}
