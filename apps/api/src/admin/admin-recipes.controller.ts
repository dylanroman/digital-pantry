import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from "@nestjs/common";
import { ApiExcludeController } from "@nestjs/swagger";

import { Paginated } from "../common/dto/pagination.dto.js";
import { ParseUuidPipe } from "../common/pipes/parse-uuid.pipe.js";
import {
  AdminOnly,
  type AuthenticatedAdmin,
  CurrentAdmin,
} from "./admin-auth.guard.js";
import { AdminRecipesService } from "./admin-recipes.service.js";
import {
  AdminRecipeCountsDto,
  AdminRecipeDto,
  AdminRecipesQueryDto,
} from "./dto/admin.dto.js";

@ApiExcludeController()
@AdminOnly()
@Controller("admin/recipes")
export class AdminRecipesController {
  constructor(private readonly recipes: AdminRecipesService) {}

  @Get()
  list(
    @Query() query: AdminRecipesQueryDto,
  ): Promise<Paginated<AdminRecipeDto>> {
    return this.recipes.list(query);
  }

  @Get("counts")
  counts(): Promise<AdminRecipeCountsDto> {
    return this.recipes.counts();
  }

  @Post(":recipeId/approve")
  @HttpCode(HttpStatus.OK)
  approve(
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param("recipeId", ParseUuidPipe) recipeId: string,
  ): Promise<AdminRecipeDto> {
    return this.recipes.approve(admin.adminId, recipeId);
  }

  @Post(":recipeId/remove")
  @HttpCode(HttpStatus.OK)
  remove(
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param("recipeId", ParseUuidPipe) recipeId: string,
  ): Promise<AdminRecipeDto> {
    return this.recipes.remove(admin.adminId, recipeId);
  }
}
