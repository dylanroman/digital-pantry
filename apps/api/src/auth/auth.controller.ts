import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";

import { RateLimitGuard } from "../common/rate-limit/rate-limit.js";
import type { AuthenticatedUser } from "../common/decorators/current-user.decorator.js";
import { CurrentUser } from "../common/decorators/current-user.decorator.js";
import { Public } from "../common/decorators/public.decorator.js";
import {
  ApiEnvelopeResponse,
  ApiErrorResponses,
} from "../common/swagger/api-responses.decorator.js";
import { UserProfileDto } from "../users/dto/user-profile.dto.js";
import { UsersService } from "../users/users.service.js";
import { AuthService } from "./auth.service.js";
import { AuthResponseDto } from "./dto/auth-response.dto.js";
import { LoginDto, RegisterDto, SetPasswordDto } from "./dto/auth.dto.js";
import { SignInMethodsDto } from "./dto/sign-in-methods.dto.js";
import { GoogleAuthService } from "./google/google-auth.service.js";

@ApiTags("Auth")
@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly users: UsersService,
    private readonly google: GoogleAuthService,
  ) {}

  @Public()
  @UseGuards(RateLimitGuard)
  @Post("register")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Create an account and receive an access token" })
  @ApiEnvelopeResponse(AuthResponseDto, { status: HttpStatus.CREATED })
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.CONFLICT,
    HttpStatus.TOO_MANY_REQUESTS,
  )
  register(@Body() dto: RegisterDto): Promise<AuthResponseDto> {
    return this.auth.register(dto);
  }

  @Public()
  @UseGuards(RateLimitGuard)
  @Post("login")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Exchange email + password for an access token" })
  @ApiEnvelopeResponse(AuthResponseDto)
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.UNAUTHORIZED,
    HttpStatus.TOO_MANY_REQUESTS,
  )
  login(@Body() dto: LoginDto): Promise<AuthResponseDto> {
    return this.auth.login(dto);
  }

  @Get("sign-in-methods")
  @ApiBearerAuth()
  @ApiOperation({
    summary: "How the signed-in user can sign in: password and/or Google",
  })
  @ApiEnvelopeResponse(SignInMethodsDto)
  @ApiErrorResponses(HttpStatus.UNAUTHORIZED)
  signInMethods(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SignInMethodsDto> {
    return this.google.signInMethods(user.userId);
  }

  @Post("password")
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      "Add a password to an account that has none (one created with Google)",
  })
  @ApiEnvelopeResponse(SignInMethodsDto)
  @ApiErrorResponses(
    HttpStatus.BAD_REQUEST,
    HttpStatus.UNAUTHORIZED,
    HttpStatus.CONFLICT,
  )
  async setPassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SetPasswordDto,
  ): Promise<SignInMethodsDto> {
    await this.auth.setPassword(user.userId, dto.password);
    return this.google.signInMethods(user.userId);
  }

  @Get("me")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Return the user identified by the access token" })
  @ApiEnvelopeResponse(UserProfileDto)
  @ApiErrorResponses(HttpStatus.UNAUTHORIZED)
  me(@CurrentUser() user: AuthenticatedUser): Promise<UserProfileDto> {
    return this.users.getProfile(user.userId);
  }
}
