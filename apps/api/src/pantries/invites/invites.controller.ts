import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  Patch,
  Query,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from "@nestjs/swagger";

import type { AuthenticatedUser } from "../../common/decorators/current-user.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { Paginated } from "../../common/dto/pagination.dto.js";
import { ParseUuidPipe } from "../../common/pipes/parse-uuid.pipe.js";
import {
  ApiEnvelopeResponse,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from "../../common/swagger/api-responses.decorator.js";
import {
  ListInvitesQueryDto,
  PantryInviteDto,
  RespondToInviteDto,
} from "./dto/invite.dto.js";
import { InvitesService } from "./invites.service.js";

/** Invitee-side endpoints: the caller's own invites. */
@ApiTags("Invites")
@ApiBearerAuth()
@ApiErrorResponses(HttpStatus.UNAUTHORIZED, HttpStatus.BAD_REQUEST)
@Controller("invites")
export class InvitesController {
  constructor(private readonly invites: InvitesService) {}

  @Get()
  @ApiOperation({ summary: "List invites received by the caller" })
  @ApiPaginatedResponse(PantryInviteDto)
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListInvitesQueryDto,
  ): Promise<Paginated<PantryInviteDto>> {
    return this.invites.listForUser(user.userId, query);
  }

  @Patch(":pantryId/:userId")
  @ApiOperation({ summary: "Accept or decline an invite (invited user only)" })
  @ApiParam({ name: "pantryId", format: "uuid" })
  @ApiParam({
    name: "userId",
    format: "uuid",
    description: "Must be the caller's userId",
  })
  @ApiEnvelopeResponse(PantryInviteDto)
  @ApiErrorResponses(HttpStatus.NOT_FOUND, HttpStatus.CONFLICT)
  respond(
    @CurrentUser() user: AuthenticatedUser,
    @Param("pantryId", ParseUuidPipe) pantryId: string,
    @Param("userId", ParseUuidPipe) userId: string,
    @Body() dto: RespondToInviteDto,
  ): Promise<PantryInviteDto> {
    return this.invites.respond(user.userId, pantryId, userId, dto);
  }
}
