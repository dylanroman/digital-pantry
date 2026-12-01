import { randomUUID } from "node:crypto";

import type {
  PrismaClient,
  RecipeStatus,
} from "../../generated/prisma/client.js";
import { checkRecipe, markDuplicates, NEEDS_APPROVAL } from "./checks.js";
import { countUses, readCookbook, STAPLES, type WikiPage } from "./cookbook.js";

export interface LoadResult {
  recipes: number;
  published: number;
  held: number;
  /** Of those, held only because meat and fish need approval. */
  awaitingApproval: number;
  /** Already up to date, or kept hidden or removed. */
  unchanged: number;
  heldBy: Record<string, number>;
}

interface RecipeRow {
  recipeId: string;
  sourcePageId: number;
  sourceRevisionId: number;
  sourceTitle: string;
  title: string;
  status: RecipeStatus;
  requiredCount: number;
}

const BATCH = 500;

async function inBatches<T>(
  rows: T[],
  write: (batch: T[]) => Promise<unknown>,
): Promise<void> {
  for (let i = 0; i < rows.length; i += BATCH) {
    await write(rows.slice(i, i + BATCH));
  }
}

/**
 * Loads Cookbook pages, publishing those that pass the checks. Loading again
 * updates them: ratings and reports are kept, and what an admin removed or
 * users reported stays off the site.
 */
export async function loadRecipes(
  prisma: PrismaClient,
  pages: WikiPage[],
): Promise<LoadResult> {
  const book = readCookbook(pages);
  // A handful of recipes can't say which ingredients are unusual.
  const uses = book.recipes.length >= 200 ? countUses(book.recipes) : undefined;
  const all = book.recipes.map((recipe) => ({
    recipe,
    checked: checkRecipe(recipe, uses),
  }));
  markDuplicates(all);

  return prisma.$transaction(
    async (tx) => {
      // Ingredients keep their ids: grocery lists refer to them.
      const known = new Map(
        (await tx.ingredient.findMany()).map((i) => [
          i.ingredientName,
          i.ingredientId,
        ]),
      );
      const added = [...book.ingredients.keys()]
        .filter((name) => !known.has(name))
        .map((name) => ({
          ingredientId: randomUUID(),
          ingredientName: name,
          isStaple: STAPLES.has(name),
        }));
      await inBatches(added, (data) => tx.ingredient.createMany({ data }));
      for (const row of added) known.set(row.ingredientName, row.ingredientId);
      const staples = [...known.keys()].filter((name) => STAPLES.has(name));
      await tx.ingredient.updateMany({ data: { isStaple: false } });
      await tx.ingredient.updateMany({
        where: { ingredientName: { in: staples } },
        data: { isStaple: true },
      });
      await tx.ingredientAlias.deleteMany();
      const aliases = [...book.ingredients].flatMap(([name, keys]) =>
        [...keys].map((alias) => ({ alias, ingredientId: known.get(name)! })),
      );
      await inBatches(aliases, (data) =>
        tx.ingredientAlias.createMany({ data }),
      );

      const existing = new Map(
        (
          await tx.recipe.findMany({
            select: {
              recipeId: true,
              sourcePageId: true,
              sourceRevisionId: true,
              status: true,
              review: { select: { reviewedRevisionId: true } },
            },
          })
        ).map((row) => [row.sourcePageId, row]),
      );

      const result: LoadResult = {
        recipes: all.length,
        published: 0,
        held: 0,
        awaitingApproval: 0,
        unchanged: 0,
        heldBy: {},
      };
      const rows = {
        facts: [] as {
          recipeId: string;
          kind: "DESCRIPTION" | "SERVINGS" | "TIME";
          value: string;
        }[],
        lines: [] as {
          recipeId: string;
          position: number;
          kind: (typeof all)[number]["recipe"]["lines"][number]["kind"];
          line: string;
        }[],
        lineIngredients: [] as {
          recipeId: string;
          position: number;
          ingredientId: string;
        }[],
        temperatures: [] as {
          recipeId: string;
          temperature: (typeof all)[number]["checked"]["temperatures"][number];
        }[],
        issues: [] as {
          recipeId: string;
          position: number;
          code: string;
          detail: string;
        }[],
      };
      const creates: RecipeRow[] = [];
      const updates: RecipeRow[] = [];

      for (const { recipe, checked } of all) {
        const before = existing.get(recipe.pageId);
        existing.delete(recipe.pageId);
        const passed = checked.issues.length === 0;
        const approved =
          before?.review?.reviewedRevisionId === recipe.revisionId;
        const kept =
          before?.status === "REMOVED" || before?.status === "HIDDEN";
        const status = kept
          ? before.status
          : passed || approved
            ? "PUBLISHED"
            : "HELD";
        if (kept) result.unchanged++;
        else if (status === "PUBLISHED") result.published++;
        else {
          result.held++;
          if (checked.issues.every((issue) => issue.code === NEEDS_APPROVAL)) {
            result.awaitingApproval++;
          }
        }
        for (const code of new Set(checked.issues.map((issue) => issue.code))) {
          result.heldBy[code] = (result.heldBy[code] ?? 0) + 1;
        }

        const recipeId = before?.recipeId ?? randomUUID();
        const required = recipe.lines.filter(
          (line) =>
            line.kind === "INGREDIENT" &&
            !line.ingredients.some((name) => STAPLES.has(name)),
        ).length;
        const data = {
          sourcePageId: recipe.pageId,
          sourceRevisionId: recipe.revisionId,
          sourceTitle: recipe.title,
          title: recipe.title,
          status,
          requiredCount: required,
        };
        if (before) updates.push({ recipeId, ...data });
        else creates.push({ recipeId, ...data });

        for (const [kind, value] of [
          ["DESCRIPTION", recipe.description],
          ["SERVINGS", recipe.servings],
          ["TIME", recipe.time],
        ] as const) {
          if (value) rows.facts.push({ recipeId, kind, value });
        }
        recipe.lines.forEach((line, position) => {
          rows.lines.push({
            recipeId,
            position,
            kind: line.kind,
            line: line.text,
          });
          for (const name of line.ingredients) {
            const ingredientId = known.get(name);
            if (ingredientId) {
              rows.lineIngredients.push({ recipeId, position, ingredientId });
            }
          }
        });
        for (const temperature of checked.temperatures) {
          rows.temperatures.push({ recipeId, temperature });
        }
        checked.issues.forEach((issue, position) =>
          rows.issues.push({ recipeId, position, ...issue }),
        );
      }

      // Replace what existing recipes say. Updating them one at a time takes
      // many minutes over the internet. What was hidden or removed stays so,
      // even since the load began.
      await inBatches(
        updates,
        (batch) => tx.$executeRaw`
          UPDATE recipe r SET
            source_revision_id = u.revision,
            source_title = u.source_title,
            title = u.title,
            status = CASE WHEN r.status IN ('HIDDEN', 'REMOVED') THEN r.status
                          ELSE u.status::recipe_status END,
            required_count = u.required,
            loaded_at = now()
          FROM unnest(
            ${batch.map((row) => row.recipeId)}::uuid[],
            ${batch.map((row) => row.sourceRevisionId)}::int[],
            ${batch.map((row) => row.sourceTitle)}::text[],
            ${batch.map((row) => row.title)}::text[],
            ${batch.map((row) => row.status)}::text[],
            ${batch.map((row) => row.requiredCount)}::int[]
          ) AS u(recipe_id, revision, source_title, title, status, required)
          WHERE r.recipe_id = u.recipe_id`,
      );
      const where = { recipeId: { in: updates.map((row) => row.recipeId) } };
      await tx.recipeFact.deleteMany({ where });
      await tx.recipeLine.deleteMany({ where });
      await tx.recipeTemperature.deleteMany({ where });
      await tx.recipeIssue.deleteMany({ where });
      await inBatches(creates, (data) => tx.recipe.createMany({ data }));
      await inBatches(rows.facts, (data) => tx.recipeFact.createMany({ data }));
      await inBatches(rows.lines, (data) => tx.recipeLine.createMany({ data }));
      await inBatches(rows.lineIngredients, (data) =>
        tx.recipeLineIngredient.createMany({ data }),
      );
      await inBatches(rows.temperatures, (data) =>
        tx.recipeTemperature.createMany({ data }),
      );
      await inBatches(rows.issues, (data) =>
        tx.recipeIssue.createMany({ data }),
      );
      // Pages that are gone from the Cookbook aren't shown any more.
      await tx.recipe.updateMany({
        where: {
          recipeId: { in: [...existing.values()].map((row) => row.recipeId) },
          status: "PUBLISHED",
        },
        data: { status: "HELD" },
      });
      return result;
    },
    { timeout: 600_000, maxWait: 30_000 },
  );
}
