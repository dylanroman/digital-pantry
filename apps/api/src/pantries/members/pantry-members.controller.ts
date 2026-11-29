import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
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
  ApiErrorResponses,
  ApiPaginatedResponse,
} from "../../common/swagger/api-responses.decorator.js";
import { PantryMemberDto } from "./dto/member.dto.js";
import { PantryMembersService } from "./pantry-members.service.js";

@ApiTags("Pantry members")
@ApiBearerAuth()
@ApiParam({ name: "pantryId", format: "uuid" })
@ApiErrorResponses(
  HttpStatus.UNAUTHORIZED,
  HttpStatus.BAD_REQUEST,
  HttpStatus.NOT_FOUND,
)
@Controller("pantries/:pantryId/members")
export class PantryMembersController {
  constructor(private readonly members: PantryMembersService) {}

  @Get()
  @ApiOperation({ summary: "List pantry members (any member)" })
  @ApiPaginatedResponse(PantryMemberDto)
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Param("pantryId", ParseUuidPipe) pantryId: string,
    @Query() query: PaginationQueryDto,
  ): Promise<Paginated<PantryMemberDto>> {
    return this.members.list(user.userId, pantryId, query);
  }

  @Delete(":userId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      "Remove a member (owner), or leave the pantry (member removing themselves)",
  })
  @ApiParam({ name: "userId", format: "uuid" })
  @ApiNoContentResponse({ description: "Member removed" })
  @ApiErrorResponses(HttpStatus.FORBIDDEN, HttpStatus.CONFLICT)
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param("pantryId", ParseUuidPipe) pantryId: string,
    @Param("userId", ParseUuidPipe) userId: string,
  ): Promise<void> {
    return this.members.remove(user.userId, pantryId, userId);
  }
}
