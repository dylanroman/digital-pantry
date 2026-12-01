import { Injectable, Logger, NotFoundException } from "@nestjs/common";

import { Paginated, toSkipTake } from "../common/dto/pagination.dto.js";
import { Prisma, type RecipeStatus } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { NEEDS_APPROVAL } from "../recipes/import/checks.js";
import { recipeSource } from "../recipes/recipes.service.js";
import type {
  AdminRecipeDto,
  AdminRecipesQueryDto,
  AdminRecipeCountsDto,
} from "./dto/admin.dto.js";

const INCLUDE = {
  lines: { orderBy: { position: "asc" as const } },
  issues: { orderBy: { position: "asc" as const } },
  reports: { orderBy: { reportedAt: "desc" as const } },
  review: true,
  ratings: { select: { stars: true } },
} satisfies Prisma.RecipeInclude;

/** Nothing else is wrong with it. */
const ONLY_NEEDS_APPROVAL: Prisma.RecipeWhereInput = {
  status: "HELD",
  issues: {
    some: { code: NEEDS_APPROVAL },
    every: { code: NEEDS_APPROVAL },
  },
};
/** Failed another check, or is gone from the Cookbook. */
const HELD_OTHERWISE: Prisma.RecipeWhereInput = {
  status: "HELD",
  NOT: ONLY_NEEDS_APPROVAL,
};

/** Looking over recipes: what was published, held back or reported. */
@Injectable()
export class AdminRecipesService {
  private readonly logger = new Logger(AdminRecipesService.name);

  constructor(private readonly prisma: PrismaService) {}

  async counts(): Promise<AdminRecipeCountsDto> {
    const [groups, reviewed, awaitingApproval] = await Promise.all([
      this.prisma.recipe.groupBy({ by: ["status"], _count: true }),
      this.prisma.recipe.count({
        where: { status: "PUBLISHED", review: { isNot: null } },
      }),
      this.prisma.recipe.count({ where: ONLY_NEEDS_APPROVAL }),
    ]);
    const count = (status: RecipeStatus) =>
      groups.find((group) => group.status === status)?._count ?? 0;
    return {
      published: count("PUBLISHED"),
      reviewed,
      awaitingApproval,
      held: count("HELD") - awaitingApproval,
      hidden: count("HIDDEN"),
      removed: count("REMOVED"),
    };
  }

  /**
   * By title; SAMPLE is published recipes nobody has reviewed, in a fixed
   * random order, for spot checks.
   */
  async list(query: AdminRecipesQueryDto): Promise<Paginated<AdminRecipeDto>> {
    const sample = query.status === "SAMPLE";
    const where: Prisma.RecipeWhereInput = {
      ...filter(query.status),
      ...(query.search
        ? { title: { contains: query.search, mode: "insensitive" } }
        : {}),
    };
    const total = await this.prisma.recipe.count({ where });
    const { skip, take } = toSkipTake(query);
    let ids: string[] | undefined;
    if (sample) {
      const rows = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT r.recipe_id AS id FROM recipe r
        LEFT JOIN recipe_review v USING (recipe_id)
        WHERE r.status = 'PUBLISHED' AND v.recipe_id IS NULL
          AND r.title ILIKE ${`%${(query.search ?? "").replace(/[\\%_]/g, "\\$&")}%`}
        ORDER BY md5(r.source_page_id::text) LIMIT ${take}::int OFFSET ${skip}::int`;
      ids = rows.map((row) => row.id);
    }
    const recipes = await this.prisma.recipe.findMany({
      where: ids ? { recipeId: { in: ids } } : where,
      include: INCLUDE,
      ...(ids
        ? {}
        : { orderBy: [{ title: "asc" }, { recipeId: "asc" }], skip, take }),
    });
    if (ids) {
      const order = new Map(ids.map((id, index) => [id, index]));
      recipes.sort((a, b) => order.get(a.recipeId)! - order.get(b.recipeId)!);
    }
    return Paginated.of(recipes.map(toDto), total, query);
  }

  /** Publishes it, for good until the page changes, and clears its reports. */
  async approve(adminId: string, recipeId: string): Promise<AdminRecipeDto> {
    const recipe = await this.find(recipeId);
    const reviewedRevisionId = recipe.sourceRevisionId;
    await this.prisma.$transaction([
      this.prisma.recipe.update({
        where: { recipeId },
        data: { status: "PUBLISHED" },
      }),
      this.prisma.recipeReview.upsert({
        where: { recipeId },
        create: { recipeId, reviewedRevisionId },
        update: { reviewedRevisionId, reviewedAt: new Date() },
      }),
      this.prisma.recipeReport.deleteMany({ where: { recipeId } }),
    ]);
    this.logger.log({ adminId, recipeId }, "Admin approved a recipe");
    return toDto(await this.find(recipeId));
  }

  /** Takes it off the site; loading recipes again doesn't bring it back. */
  async remove(adminId: string, recipeId: string): Promise<AdminRecipeDto> {
    await this.find(recipeId);
    await this.prisma.recipe.update({
      where: { recipeId },
      data: { status: "REMOVED" },
    });
    this.logger.log({ adminId, recipeId }, "Admin removed a recipe");
    return toDto(await this.find(recipeId));
  }

  private async find(recipeId: string) {
    const recipe = await this.prisma.recipe.findUnique({
      where: { recipeId },
      include: INCLUDE,
    });
    if (!recipe) throw new NotFoundException("Recipe not found");
    return recipe;
  }
}

function toDto(
  recipe: Prisma.RecipeGetPayload<{ include: typeof INCLUDE }>,
): AdminRecipeDto {
  const stars = recipe.ratings.map((rating) => rating.stars);
  return {
    recipeId: recipe.recipeId,
    title: recipe.title,
    status: recipe.status,
    sourceUrl: recipeSource(recipe.sourceTitle).url,
    reviewed: recipe.review?.reviewedRevisionId === recipe.sourceRevisionId,
    issues: recipe.issues.map(({ code, detail }) => ({ code, detail })),
    reports: recipe.reports.map(({ reason, reportedAt }) => ({
      reason,
      reportedAt: reportedAt.toISOString(),
    })),
    ratingAverage: stars.length
      ? Math.round((stars.reduce((a, b) => a + b, 0) / stars.length) * 10) / 10
      : null,
    ratingCount: stars.length,
    lines: recipe.lines.map(({ kind, line }) => ({ kind, text: line })),
  };
}

function filter(
  status: AdminRecipesQueryDto["status"],
): Prisma.RecipeWhereInput {
  switch (status) {
    case "SAMPLE":
      return { status: "PUBLISHED", review: { is: null } };
    case "REVIEW":
      return ONLY_NEEDS_APPROVAL;
    case "HELD":
      return HELD_OTHERWISE;
    default:
      return { status };
  }
}
