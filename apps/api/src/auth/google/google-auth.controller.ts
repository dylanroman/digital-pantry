import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";

import { RateLimitGuard } from "../../common/rate-limit/rate-limit.js";
import type { AuthenticatedUser } from "../../common/decorators/current-user.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { Public } from "../../common/decorators/public.decorator.js";
import {
  ApiEnvelopeResponse,
  ApiErrorResponses,
} from "../../common/swagger/api-responses.decorator.js";
import { AuthResponseDto } from "../dto/auth-response.dto.js";
import { SignInMethodsDto } from "../dto/sign-in-methods.dto.js";
import {
  GoogleIdTokenDto,
  GoogleLinkWithPasswordDto,
  GoogleSignInResponseDto,
} from "./dto/google.dto.js";
import { GoogleAuthService } from "./google-auth.service.js";

@ApiTags("Auth")
@Controller("auth/google")
export class GoogleAuthController {
  constructor(private readonly google: GoogleAuthService) {}

  @Public()
  @UseGuards(RateLimitGuard)
  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "Sign in with a Google ID token: signs in a linked account, creates an account for a new email, or returns LINK_REQUIRED when the email already has an account",
  })
  @ApiEnvelopeResponse(GoogleSignInResponseDto)
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.UNAUTHORIZED,
    HttpStatus.TOO_MANY_REQUESTS,
    HttpStatus.BAD_GATEWAY,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  signIn(@Body() dto: GoogleIdTokenDto): Promise<GoogleSignInResponseDto> {
    return this.google.signIn(dto);
  }

  @Public()
  @UseGuards(RateLimitGuard)
  @Post("link-with-password")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "After LINK_REQUIRED: confirm the existing account's password to link Google, and sign in",
  })
  @ApiEnvelopeResponse(AuthResponseDto)
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.UNAUTHORIZED,
    HttpStatus.CONFLICT,
    HttpStatus.TOO_MANY_REQUESTS,
  )
  linkWithPassword(
    @Body() dto: GoogleLinkWithPasswordDto,
  ): Promise<AuthResponseDto> {
    return this.google.linkWithPassword(dto);
  }

  @Post("link")
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      "Link a Google account to the signed-in user. Its email must match the account's email.",
  })
  @ApiEnvelopeResponse(SignInMethodsDto)
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.UNAUTHORIZED,
    HttpStatus.CONFLICT,
    HttpStatus.BAD_GATEWAY,
    HttpStatus.SERVICE_UNAVAILABLE,
  )
  link(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: GoogleIdTokenDto,
  ): Promise<SignInMethodsDto> {
    return this.google.link(user.userId, dto);
  }

  @Delete()
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      "Disconnect the linked Google account (the account must have a password)",
  })
  @ApiEnvelopeResponse(SignInMethodsDto)
  @ApiErrorResponses(
    HttpStatus.UNAUTHORIZED,
    HttpStatus.NOT_FOUND,
    HttpStatus.CONFLICT,
  )
  unlink(@CurrentUser() user: AuthenticatedUser): Promise<SignInMethodsDto> {
    return this.google.unlink(user.userId);
  }
}
