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
  UseGuards,
} from "@nestjs/common";
import { ApiExcludeController } from "@nestjs/swagger";

import { LoginDto } from "../auth/dto/auth.dto.js";
import { Public } from "../common/decorators/public.decorator.js";
import { Paginated } from "../common/dto/pagination.dto.js";
import { ParseUuidPipe } from "../common/pipes/parse-uuid.pipe.js";
import { RateLimitGuard } from "../common/rate-limit/rate-limit.js";
import {
  AdminOnly,
  type AuthenticatedAdmin,
  CurrentAdmin,
} from "./admin-auth.guard.js";
import { AdminAuthService } from "./admin-auth.service.js";
import { AdminService } from "./admin.service.js";
import { RetentionService } from "./retention.service.js";
import {
  AdminLoginResponseDto,
  AdminStatsDto,
  AdminUserDto,
  ListUsersQueryDto,
  RetentionDto,
  RetentionQueryDto,
} from "./dto/admin.dto.js";

/** Not in the Swagger docs, which are public. */
@ApiExcludeController()
@Controller("admin/login")
export class AdminLoginController {
  constructor(private readonly auth: AdminAuthService) {}

  @Public()
  @UseGuards(RateLimitGuard)
  @Post()
  @HttpCode(HttpStatus.OK)
  login(@Body() dto: LoginDto): Promise<AdminLoginResponseDto> {
    return this.auth.login(dto);
  }
}

@ApiExcludeController()
@AdminOnly()
@Controller("admin")
export class AdminController {
  constructor(
    private readonly auth: AdminAuthService,
    private readonly admin: AdminService,
    private readonly retentions: RetentionService,
  ) {}

  @Post("logout")
  @HttpCode(HttpStatus.NO_CONTENT)
  logout(@CurrentAdmin() admin: AuthenticatedAdmin): Promise<void> {
    return this.auth.logout(admin.sessionId);
  }

  @Get("stats")
  stats(@CurrentAdmin() admin: AuthenticatedAdmin): Promise<AdminStatsDto> {
    return this.admin.stats(admin.adminId);
  }

  @Get("retention")
  retention(@Query() query: RetentionQueryDto): Promise<RetentionDto> {
    return this.retentions.get(query.period);
  }

  @Get("users")
  listUsers(
    @Query() query: ListUsersQueryDto,
  ): Promise<Paginated<AdminUserDto>> {
    return this.admin.listUsers(query);
  }

  @Post("users/:userId/logout")
  @HttpCode(HttpStatus.NO_CONTENT)
  logoutUser(
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param("userId", ParseUuidPipe) userId: string,
  ): Promise<void> {
    return this.admin.logoutUser(admin.adminId, userId);
  }

  @Delete("users/:userId")
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteUser(
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param("userId", ParseUuidPipe) userId: string,
  ): Promise<void> {
    return this.admin.deleteUser(admin.adminId, userId);
  }
}
