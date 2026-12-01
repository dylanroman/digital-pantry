import { Injectable, NotFoundException } from "@nestjs/common";

import { Paginated, toSkipTake } from "../common/dto/pagination.dto.js";
import { Prisma, type RecipeReportReason } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { PantryAccessService } from "../pantries/pantry-access.service.js";
import type {
  AddedGroceriesDto,
  ListRecipesQueryDto,
  RecipeDetailDto,
  RecipeRatingDto,
  RecipeSourceDto,
  RecipeSummaryDto,
} from "./dto/recipe.dto.js";
import { IngredientsService } from "./ingredients.service.js";

const NOT_FOUND = "Recipe not found";
/** Reports (of any kind) that hide a recipe. */
export const REPORTS_TO_HIDE = 3;
/** One of these hides a recipe that no admin has approved. */
const URGENT: RecipeReportReason[] = ["SAFETY", "COPYRIGHT"];
/** A recipe no admin has approved is hidden below this many stars... */
const LOW_STARS = 2;
/** ...from this many ratings, so one person can't hide it. */
const RATINGS_TO_HIDE = 3;

export function recipeSource(title: string): RecipeSourceDto {
  return {
    title,
    url: `https://en.wikibooks.org/wiki/Cookbook:${encodeURIComponent(
      title.replace(/ /g, "_"),
    )}`,
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
  };
}

@Injectable()
export class RecipesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: PantryAccessService,
    private readonly ingredients: IngredientsService,
  ) {}

  /**
   * Published recipes. With a pantry: what it has the most of first.
   * Otherwise the best rated first (unrated count as 3 stars), then by title.
   */
  async list(
    userId: string,
    query: ListRecipesQueryDto,
  ): Promise<Paginated<RecipeSummaryDto>> {
    const { pantryId } = query;
    const have = pantryId ? await this.pantryHas(userId, pantryId) : null;
    const words = (query.search ?? "").split(/\s+/).filter(Boolean).slice(0, 8);
    const { skip, take } = toSkipTake(query);
    const [[total], rows] = await Promise.all([
      this.prisma.$queryRaw<{ count: number }[]>`
        SELECT COUNT(*)::int AS count FROM recipe r
        WHERE r.status = 'PUBLISHED' ${titleWords(words)}`,
      this.prisma.$queryRaw<
        {
          recipeId: string;
          title: string;
          requiredCount: number;
          haveCount: number;
          average: number | null;
          ratings: number;
        }[]
      >`
        WITH has AS (
          SELECT l.recipe_id, COUNT(DISTINCT l.position)::int AS have
          FROM recipe_line_ingredient li
          JOIN recipe_line l USING (recipe_id, position)
          WHERE li.ingredient_id = ANY(${have ?? []}::uuid[])
            AND l.kind = 'INGREDIENT'
            AND NOT EXISTS (
              SELECT 1 FROM recipe_line_ingredient s
              JOIN ingredient i USING (ingredient_id)
              WHERE s.recipe_id = l.recipe_id AND s.position = l.position
                AND i.is_staple)
          GROUP BY l.recipe_id
        ), rated AS (
          SELECT recipe_id, AVG(stars)::float8 AS average,
                 COUNT(*)::int AS ratings
          FROM recipe_rating GROUP BY recipe_id
        )
        SELECT r.recipe_id AS "recipeId", r.title,
               r.required_count AS "requiredCount",
               COALESCE(h.have, 0) AS "haveCount",
               d.average, COALESCE(d.ratings, 0) AS ratings
        FROM recipe r
        LEFT JOIN has h USING (recipe_id)
        LEFT JOIN rated d USING (recipe_id)
        WHERE r.status = 'PUBLISHED' ${titleWords(words)}
        ORDER BY COALESCE(h.have, 0)::float8 / GREATEST(r.required_count, 1) DESC,
                 -- Then the fewest to buy (without a pantry they're all equal).
                 CASE WHEN ${have !== null}
                      THEN r.required_count - COALESCE(h.have, 0) END,
                 COALESCE(d.average, 3) DESC, r.title, r.recipe_id
        LIMIT ${take}::int OFFSET ${skip}::int`,
    ]);
    const facts = await this.facts(rows.map((row) => row.recipeId));
    return Paginated.of(
      rows.map((row) => ({
        recipeId: row.recipeId,
        title: row.title,
        ...facts.get(row.recipeId)!,
        requiredCount: row.requiredCount,
        haveCount: have ? row.haveCount : null,
        rating: ratingDto(row.average, row.ratings),
      })),
      total?.count ?? 0,
      query,
    );
  }

  async get(
    userId: string,
    recipeId: string,
    pantryId: string | undefined,
  ): Promise<RecipeDetailDto> {
    const have = pantryId
      ? new Set(await this.pantryHas(userId, pantryId))
      : null;
    const recipe = await this.prisma.recipe.findFirst({
      where: { recipeId, status: "PUBLISHED" },
      include: {
        lines: {
          orderBy: { position: "asc" },
          include: {
            ingredients: {
              include: { ingredient: { select: { isStaple: true } } },
            },
          },
        },
        temperatures: { orderBy: { temperature: "asc" } },
        ratings: { where: { userId } },
        reports: { where: { userId } },
      },
    });
    if (!recipe) throw new NotFoundException(NOT_FOUND);
    const [facts, rating] = await Promise.all([
      this.facts([recipeId]),
      this.rating(recipeId),
    ]);
    const lines = recipe.lines.map((line) => {
      const staple = line.ingredients.some((i) => i.ingredient.isStaple);
      const isIngredient =
        line.kind === "INGREDIENT" || line.kind === "OPTIONAL_INGREDIENT";
      return {
        kind: line.kind,
        text: line.line,
        staple,
        have:
          have && isIngredient
            ? line.ingredients.some((i) => have.has(i.ingredientId))
            : null,
      };
    });
    return {
      recipeId,
      title: recipe.title,
      ...facts.get(recipeId)!,
      requiredCount: recipe.requiredCount,
      haveCount: have
        ? lines.filter((l) => l.kind === "INGREDIENT" && !l.staple && l.have)
            .length
        : null,
      rating,
      lines,
      temperatures: recipe.temperatures.map((row) => row.temperature),
      source: recipeSource(recipe.sourceTitle),
      myStars: recipe.ratings[0]?.stars ?? null,
      reported: recipe.reports.length > 0,
    };
  }

  /** One rating per user, which can be changed. */
  async rate(
    userId: string,
    recipeId: string,
    stars: number,
  ): Promise<RecipeRatingDto> {
    await this.requirePublished(recipeId);
    await this.prisma.recipeRating.upsert({
      where: { recipeId_userId: { recipeId, userId } },
      create: { recipeId, userId, stars },
      update: { stars, ratedAt: new Date() },
    });
    const rating = await this.rating(recipeId);
    if (
      rating.count >= RATINGS_TO_HIDE &&
      rating.average !== null &&
      rating.average < LOW_STARS
    ) {
      await this.hide(recipeId, { unlessApproved: true });
    }
    return rating;
  }

  async unrate(userId: string, recipeId: string): Promise<RecipeRatingDto> {
    await this.requirePublished(recipeId);
    await this.prisma.recipeRating.deleteMany({ where: { recipeId, userId } });
    return this.rating(recipeId);
  }

  /** Hides it until an admin looks, if it's urgent or others reported it too. */
  async report(
    userId: string,
    recipeId: string,
    reason: RecipeReportReason,
  ): Promise<void> {
    await this.requirePublished(recipeId);
    await this.prisma.recipeReport.upsert({
      where: { recipeId_userId: { recipeId, userId } },
      create: { recipeId, userId, reason },
      update: { reason, reportedAt: new Date() },
    });
    const reports = await this.prisma.recipeReport.count({
      where: { recipeId },
    });
    if (reports >= REPORTS_TO_HIDE) await this.hide(recipeId);
    else if (URGENT.includes(reason)) {
      await this.hide(recipeId, { unlessApproved: true });
    }
  }

  /** Puts what the pantry is missing on its grocery list. */
  async addMissing(
    userId: string,
    recipeId: string,
    pantryId: string,
  ): Promise<AddedGroceriesDto> {
    const have = new Set(await this.pantryHas(userId, pantryId));
    const recipe = await this.prisma.recipe.findFirst({
      where: { recipeId, status: "PUBLISHED" },
      include: {
        lines: {
          where: { kind: "INGREDIENT" },
          orderBy: { position: "asc" },
          include: {
            ingredients: { include: { ingredient: true } },
          },
        },
      },
    });
    if (!recipe) throw new NotFoundException(NOT_FOUND);
    const missing = new Map<string, string>();
    for (const line of recipe.lines) {
      const options = line.ingredients.map((i) => i.ingredient);
      const [first] = options;
      if (!first || options.some((i) => i.isStaple || have.has(i.ingredientId)))
        continue;
      missing.set(first.ingredientId, first.ingredientName);
    }
    await this.prisma.groceryIngredient.createMany({
      data: [...missing.keys()].map((ingredientId) => ({
        pantryId,
        ingredientId,
      })),
      skipDuplicates: true,
    });
    return { added: [...missing.values()] };
  }

  // -------------------------------------------------------------------------

  private async pantryHas(userId: string, pantryId: string): Promise<string[]> {
    await this.access.requireMember(pantryId, userId);
    return this.ingredients.inPantry(pantryId);
  }

  private async requirePublished(recipeId: string): Promise<void> {
    const recipe = await this.prisma.recipe.findFirst({
      where: { recipeId, status: "PUBLISHED" },
      select: { recipeId: true },
    });
    if (!recipe) throw new NotFoundException(NOT_FOUND);
  }

  private async hide(
    recipeId: string,
    { unlessApproved = false } = {},
  ): Promise<void> {
    // Approval is for one version of the page.
    await this.prisma.$executeRaw`
      UPDATE recipe r SET status = 'HIDDEN'
      WHERE r.recipe_id = ${recipeId}::uuid AND r.status = 'PUBLISHED'
        AND NOT (${unlessApproved} AND EXISTS (
          SELECT 1 FROM recipe_review v WHERE v.recipe_id = r.recipe_id
            AND v.reviewed_revision_id = r.source_revision_id))`;
  }

  private async rating(recipeId: string): Promise<RecipeRatingDto> {
    const { _avg, _count } = await this.prisma.recipeRating.aggregate({
      where: { recipeId },
      _avg: { stars: true },
      _count: true,
    });
    return ratingDto(_avg.stars, _count);
  }

  private async facts(ids: string[]) {
    const rows = await this.prisma.recipeFact.findMany({
      where: { recipeId: { in: ids } },
    });
    return new Map(
      ids.map((id) => {
        const value = (kind: string) =>
          rows.find((row) => row.recipeId === id && row.kind === kind)?.value ??
          null;
        return [
          id,
          {
            description: value("DESCRIPTION"),
            servings: value("SERVINGS"),
            time: value("TIME"),
          },
        ];
      }),
    );
  }
}

function ratingDto(average: number | null, count: number): RecipeRatingDto {
  return {
    average: average === null ? null : Math.round(average * 10) / 10,
    count,
  };
}

/** AND title contains each word. */
function titleWords(words: string[]): Prisma.Sql {
  return words.reduce(
    (sql, word) =>
      Prisma.sql`${sql} AND r.title ILIKE ${`%${word.replace(/[\\%_]/g, "\\$&")}%`}`,
    Prisma.empty,
  );
}
