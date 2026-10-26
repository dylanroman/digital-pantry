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
  CreateInviteDto,
  ListInvitesQueryDto,
  PantryInviteDto,
} from "./dto/invite.dto";
import { InvitesService } from "./invites.service";

/** Owner-side invite management, nested under the pantry. */
@ApiTags("Pantry invites")
@ApiBearerAuth()
@ApiParam({ name: "pantryId", format: "uuid" })
@ApiErrorResponses(
  HttpStatus.UNAUTHORIZED,
  HttpStatus.BAD_REQUEST,
  HttpStatus.FORBIDDEN,
  HttpStatus.NOT_FOUND,
)
@Controller("pantries/:pantryId/invites")
export class PantryInvitesController {
  constructor(private readonly invites: InvitesService) {}

  @Post()
  @ApiOperation({ summary: "Invite a registered user by email (owner only)" })
  @ApiEnvelopeResponse(PantryInviteDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(HttpStatus.CONFLICT)
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param("pantryId", ParseUuidPipe) pantryId: string,
    @Body() dto: CreateInviteDto,
  ): Promise<PantryInviteDto> {
    return this.invites.create(user.userId, pantryId, dto);
  }

  @Get()
  @ApiOperation({ summary: "List invites sent for this pantry (owner only)" })
  @ApiPaginatedResponse(PantryInviteDto)
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Param("pantryId", ParseUuidPipe) pantryId: string,
    @Query() query: ListInvitesQueryDto,
  ): Promise<Paginated<PantryInviteDto>> {
    return this.invites.listForPantry(user.userId, pantryId, query);
  }

  @Delete(":userId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Revoke a pending invite (owner only)" })
  @ApiParam({ name: "userId", format: "uuid", description: "The invited user" })
  @ApiNoContentResponse({
    description: "Invite revoked (status set to REVOKED)",
  })
  @ApiErrorResponses(HttpStatus.CONFLICT)
  revoke(
    @CurrentUser() user: AuthenticatedUser,
    @Param("pantryId", ParseUuidPipe) pantryId: string,
    @Param("userId", ParseUuidPipe) userId: string,
  ): Promise<void> {
    return this.invites.revoke(user.userId, pantryId, userId);
  }
}
