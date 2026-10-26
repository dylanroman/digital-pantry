import { Body, Controller, Get, HttpStatus, Patch } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";

import type { AuthenticatedUser } from "../common/decorators/current-user.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import {
  ApiEnvelopeResponse,
  ApiErrorResponses,
} from "../common/swagger/api-responses.decorator";
import { UpdateUserDto } from "./dto/update-user.dto";
import { UserProfileDto } from "./dto/user-profile.dto";
import { UsersService } from "./users.service";

@ApiTags("Users")
@ApiBearerAuth()
@ApiErrorResponses(HttpStatus.UNAUTHORIZED)
@Controller("users")
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get("me")
  @ApiOperation({ summary: "Get the authenticated user's profile" })
  @ApiEnvelopeResponse(UserProfileDto)
  getMe(@CurrentUser() user: AuthenticatedUser): Promise<UserProfileDto> {
    return this.users.getProfile(user.userId);
  }

  @Patch("me")
  @ApiOperation({ summary: "Update the authenticated user's first/last name" })
  @ApiEnvelopeResponse(UserProfileDto)
  @ApiErrorResponses(HttpStatus.BAD_REQUEST)
  updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateUserDto,
  ): Promise<UserProfileDto> {
    return this.users.updateProfile(user.userId, dto);
  }
}
