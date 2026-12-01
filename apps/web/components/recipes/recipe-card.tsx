import { Badge } from "@repo/ui/badge";
import { Clock, Users } from "lucide-react";
import Link from "next/link";

import type { RecipeSummary, RecommendedRecipe } from "@/lib/api/types";
import { HAVE_ALL, haveText, shortList } from "@/lib/recipes";

import { Stars } from "./stars";

/** A link to a recipe; a recommended one says why. */
export function RecipeCard({
  recipe,
  pantry,
  haveAll = false,
}: {
  recipe: RecipeSummary | RecommendedRecipe;
  /** A pantry's id, or "none". */
  pantry: string;
  /** For the way back to the list. */
  haveAll?: boolean;
}) {
  const why = "uses" in recipe ? recipe : null;
  return (
    <Link
      href={`/recipes/${recipe.recipeId}?pantry=${pantry}${haveAll ? `&have=${HAVE_ALL}` : ""}`}
      className="flex h-full flex-col gap-2 rounded-lg border border-border bg-card p-4 shadow-card transition-colors outline-none hover:border-input focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <h3 className="font-display text-lg font-semibold break-words">
        {recipe.title}
      </h3>
      {recipe.haveCount === null ? null : (
        <p>
          <Badge
            variant={
              recipe.haveCount >= recipe.requiredCount ? "success" : undefined
            }
          >
            {haveText(recipe.haveCount, recipe.requiredCount)}
          </Badge>
        </p>
      )}
      {why ? (
        <dl className="space-y-1 text-sm break-words">
          <div>
            <dt className="inline text-muted-foreground">Uses your </dt>
            <dd className="inline">{shortList(why.uses, 4)}</dd>
          </div>
          {why.missing.length > 0 ? (
            <div>
              <dt className="inline text-muted-foreground">To buy: </dt>
              <dd className="inline">{shortList(why.missing, 4)}</dd>
            </div>
          ) : null}
        </dl>
      ) : recipe.description ? (
        <p className="line-clamp-2 text-sm text-muted-foreground">
          {recipe.description}
        </p>
      ) : null}
      <p className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-sm text-muted-foreground">
        <Stars rating={recipe.rating} />
        {recipe.time ? (
          <span className="inline-flex items-center gap-1.5">
            <Clock className="size-4 shrink-0" aria-hidden="true" />
            {recipe.time}
          </span>
        ) : null}
        {recipe.servings ? (
          <span className="inline-flex items-center gap-1.5">
            <Users className="size-4 shrink-0" aria-hidden="true" />
            {recipe.servings}
          </span>
        ) : null}
      </p>
    </Link>
  );
}
