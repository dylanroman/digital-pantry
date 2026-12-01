import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";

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
import { SessionsService } from "./sessions.service.js";

@ApiTags("Auth")
@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly users: UsersService,
    private readonly google: GoogleAuthService,
    private readonly sessions: SessionsService,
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

  @Post("logout")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: "End this session: its token stops working" })
  @ApiNoContentResponse({ description: "Logged out" })
  @ApiErrorResponses(HttpStatus.UNAUTHORIZED)
  logout(@CurrentUser() user: AuthenticatedUser): Promise<void> {
    return this.sessions.end(user.sessionId);
  }

  @Post("logout-all")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "End all of the user's sessions, on every device (this one too)",
  })
  @ApiNoContentResponse({ description: "Logged out everywhere" })
  @ApiErrorResponses(HttpStatus.UNAUTHORIZED)
  logoutAll(@CurrentUser() user: AuthenticatedUser): Promise<void> {
    return this.sessions.endAll(user.userId);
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
