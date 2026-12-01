import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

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
  RecommendedRecipeDto,
  RecommendRecipesQueryDto,
} from "./dto/recipe.dto.js";
import { IngredientsService } from "./ingredients.service.js";
import { type Candidate, pickVaried } from "./recommend.js";

const NOT_FOUND = "Recipe not found";
/** Reports (of any kind) that hide a recipe. */
export const REPORTS_TO_HIDE = 3;
/** One of these hides a recipe that no admin has approved. */
const URGENT: RecipeReportReason[] = ["SAFETY", "COPYRIGHT"];
/** A recipe no admin has approved is hidden below this many stars... */
const LOW_STARS = 2;
/** ...from this many ratings, so one person can't hide it. */
const RATINGS_TO_HIDE = 3;
/** The best recipes for a pantry that the varied picks are chosen from. */
const CANDIDATES = 80;
/** More than this many things to buy isn't cooking from the pantry. */
const MOST_MISSING = 5;
/** The least of a recipe (by weight) a pantry has for it to be recommended. */
const LEAST_COVERED = 0.25;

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
    const { pantryId, haveAll = false } = query;
    if (haveAll && !pantryId) {
      throw new BadRequestException("haveAll needs a pantryId");
    }
    const have = pantryId ? await this.pantryHas(userId, pantryId) : null;
    const words = (query.search ?? "").split(/\s+/).filter(Boolean).slice(0, 8);
    const { skip, take } = toSkipTake(query);
    // How many of each recipe's required lines the pantry has.
    const has = Prisma.sql`
        has AS (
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
        )`;
    const wanted = Prisma.sql`
        r.status = 'PUBLISHED' ${titleWords(words)}
          AND (NOT ${haveAll}::boolean
               OR COALESCE(h.have, 0) >= r.required_count)`;
    const [[total], rows] = await Promise.all([
      this.prisma.$queryRaw<{ count: number }[]>`
        WITH ${has}
        SELECT COUNT(*)::int AS count
        FROM recipe r LEFT JOIN has h USING (recipe_id)
        WHERE ${wanted}`,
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
        WITH ${has}, rated AS (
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
        WHERE ${wanted}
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

  /**
   * What to cook from a pantry. An ingredient counts for more the fewer
   * recipes call for it: having the bananas says more than having the sugar.
   * A recipe scores for how much of it the pantry has, how much of the pantry
   * it uses (so plain rice isn't always first) and its ratings. Not the ones
   * the user reported or rated 1 or 2 stars.
   */
  async recommend(
    userId: string,
    pantryId: string,
    { limit, haveAll = false }: RecommendRecipesQueryDto,
  ): Promise<RecommendedRecipeDto[]> {
    const have = await this.pantryHas(userId, pantryId);
    if (have.length === 0) return [];
    const rows = await this.prisma.$queryRaw<
      (Candidate & {
        title: string;
        requiredCount: number;
        haveCount: number;
        uses: string[];
        missing: string[];
        average: number | null;
        ratings: number;
      })[]
    >`
      WITH option AS MATERIALIZED (
        -- Each required line's ingredients, any one of which is enough.
        SELECT l.recipe_id, l.position, li.ingredient_id, i.ingredient_name,
               i.is_staple, li.ingredient_id = ANY(${have}::uuid[]) AS has
        FROM recipe r
        JOIN recipe_line l USING (recipe_id)
        LEFT JOIN recipe_line_ingredient li USING (recipe_id, position)
        LEFT JOIN ingredient i USING (ingredient_id)
        WHERE r.status = 'PUBLISHED' AND l.kind = 'INGREDIENT'
      ), weight AS (
        SELECT ingredient_id,
               ln(1 + (SELECT COUNT(*) FROM recipe WHERE status = 'PUBLISHED')
                      ::float8 / COUNT(DISTINCT recipe_id)) AS weight
        FROM option WHERE ingredient_id IS NOT NULL GROUP BY ingredient_id
      ), line AS (
        SELECT o.recipe_id, o.position,
               COALESCE(bool_or(o.has), false) AS has,
               COALESCE(MIN(w.weight), 5) AS weight,
               -- The one the pantry has, or else the most common one.
               (array_agg(o.ingredient_id ORDER BY o.has DESC, w.weight,
                          o.ingredient_name))[1] AS ingredient_id,
               (array_agg(o.ingredient_name ORDER BY o.has DESC, w.weight,
                          o.ingredient_name))[1] AS ingredient_name
        FROM option o LEFT JOIN weight w USING (ingredient_id)
        GROUP BY o.recipe_id, o.position
        HAVING NOT COALESCE(bool_or(o.is_staple), false)
      ), part AS (
        -- Flour for the dough and flour for the board: flour, once.
        SELECT recipe_id, has, MIN(weight) AS weight, COUNT(*)::int AS lines
        FROM line
        GROUP BY recipe_id, has, COALESCE(ingredient_id::text, position::text)
      ), sums AS (
        SELECT recipe_id,
               COALESCE(SUM(lines) FILTER (WHERE has), 0)::int AS have,
               COUNT(*) FILTER (WHERE NOT has)::int AS missing,
               COUNT(*) AS parts,
               COALESCE(SUM(weight) FILTER (WHERE has), 0) AS have_weight,
               SUM(weight) AS weight
        FROM part GROUP BY recipe_id
      ), rated AS (
        SELECT recipe_id, AVG(stars)::float8 AS average,
               COUNT(*)::int AS ratings, SUM(stars)::int AS stars
        FROM recipe_rating GROUP BY recipe_id
      ), best AS (
        SELECT s.recipe_id, s.have, d.average, COALESCE(d.ratings, 0) AS ratings,
               0.55 * s.have_weight / s.weight
               + 0.45 * s.have_weight / (s.have_weight + 6)
               -- As if it also had three ratings of 3 stars.
               + 0.05 * ((COALESCE(d.stars, 0) + 9)::float8
                         / (COALESCE(d.ratings, 0) + 3) - 3)
               -- Boiled rice and caramel aren't much of an idea.
               - CASE WHEN s.parts = 1 THEN 0.2 ELSE 0 END AS score
        FROM sums s LEFT JOIN rated d USING (recipe_id)
        WHERE s.have > 0 AND s.missing <= ${haveAll ? 0 : MOST_MISSING}::int
          AND s.have_weight >= ${LEAST_COVERED}::float8 * s.weight
          AND NOT EXISTS (
            SELECT 1 FROM recipe_rating x WHERE x.recipe_id = s.recipe_id
              AND x.user_id = ${userId}::uuid AND x.stars <= 2)
          AND NOT EXISTS (
            SELECT 1 FROM recipe_report x WHERE x.recipe_id = s.recipe_id
              AND x.user_id = ${userId}::uuid)
        ORDER BY score DESC, s.recipe_id LIMIT ${CANDIDATES}::int
      )
      SELECT b.recipe_id AS "recipeId", r.title, b.score::float8 AS score,
             r.required_count AS "requiredCount", b.have AS "haveCount",
             b.average, b.ratings,
             COALESCE(array_agg(l.ingredient_id::text)
               FILTER (WHERE l.ingredient_id IS NOT NULL), '{}')
               AS "ingredientIds",
             -- The most telling first.
             COALESCE(array_agg(l.ingredient_name ORDER BY l.weight DESC)
               FILTER (WHERE l.has), '{}') AS uses,
             COALESCE(array_agg(l.ingredient_name ORDER BY l.weight DESC)
               FILTER (WHERE NOT l.has AND l.ingredient_name IS NOT NULL), '{}')
               AS missing
      FROM best b JOIN recipe r USING (recipe_id) JOIN line l USING (recipe_id)
      GROUP BY b.recipe_id, r.title, b.score, r.required_count, b.have,
               b.average, b.ratings
      ORDER BY b.score DESC, r.title, b.recipe_id`;
    const picks = pickVaried(rows, limit);
    const facts = await this.facts(picks.map((row) => row.recipeId));
    return picks.map((row) => ({
      recipeId: row.recipeId,
      title: row.title,
      ...facts.get(row.recipeId)!,
      requiredCount: row.requiredCount,
      haveCount: row.haveCount,
      rating: ratingDto(row.average, row.ratings),
      uses: [...new Set(row.uses)],
      missing: [...new Set(row.missing)],
    }));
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
