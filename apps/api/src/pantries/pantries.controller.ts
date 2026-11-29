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

import type { AuthenticatedUser } from "../common/decorators/current-user.decorator.js";
import { CurrentUser } from "../common/decorators/current-user.decorator.js";
import { Paginated } from "../common/dto/pagination.dto.js";
import { ParseUuidPipe } from "../common/pipes/parse-uuid.pipe.js";
import {
  ApiEnvelopeResponse,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from "../common/swagger/api-responses.decorator.js";
import {
  CreatePantryDto,
  ListPantriesQueryDto,
  PantryDto,
  UpdatePantryDto,
} from "./dto/pantry.dto.js";
import { PantriesService } from "./pantries.service.js";

@ApiTags("Pantries")
@ApiBearerAuth()
@ApiErrorResponses(HttpStatus.UNAUTHORIZED, HttpStatus.BAD_REQUEST)
@Controller("pantries")
export class PantriesController {
  constructor(private readonly pantries: PantriesService) {}

  @Post()
  @ApiOperation({ summary: "Create a pantry owned by the caller" })
  @ApiEnvelopeResponse(PantryDto, { status: HttpStatus.CREATED })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreatePantryDto,
  ): Promise<PantryDto> {
    return this.pantries.create(user.userId, dto);
  }

  @Get()
  @ApiOperation({ summary: "List pantries the caller owns or belongs to" })
  @ApiPaginatedResponse(PantryDto)
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListPantriesQueryDto,
  ): Promise<Paginated<PantryDto>> {
    return this.pantries.list(user.userId, query);
  }

  @Get(":pantryId")
  @ApiOperation({ summary: "Get a pantry (owner or member)" })
  @ApiParam({ name: "pantryId", format: "uuid" })
  @ApiEnvelopeResponse(PantryDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND)
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param("pantryId", ParseUuidPipe) pantryId: string,
  ): Promise<PantryDto> {
    return this.pantries.get(user.userId, pantryId);
  }

  @Patch(":pantryId")
  @ApiOperation({ summary: "Rename a pantry (owner only)" })
  @ApiParam({ name: "pantryId", format: "uuid" })
  @ApiEnvelopeResponse(PantryDto)
  @ApiErrorResponses(HttpStatus.FORBIDDEN, HttpStatus.NOT_FOUND)
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param("pantryId", ParseUuidPipe) pantryId: string,
    @Body() dto: UpdatePantryDto,
  ): Promise<PantryDto> {
    return this.pantries.update(user.userId, pantryId, dto);
  }

  @Delete(":pantryId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: "Delete a pantry and everything in it (owner only)",
  })
  @ApiParam({ name: "pantryId", format: "uuid" })
  @ApiNoContentResponse({ description: "Pantry deleted" })
  @ApiErrorResponses(HttpStatus.FORBIDDEN, HttpStatus.NOT_FOUND)
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param("pantryId", ParseUuidPipe) pantryId: string,
  ): Promise<void> {
    return this.pantries.remove(user.userId, pantryId);
  }
}
