import { cn } from "@repo/ui/lib/utils";
import { Sparkles } from "lucide-react";
import Link from "next/link";

import { serverTryGet } from "@/lib/api/server";
import type { Pantry, RecommendedRecipe } from "@/lib/api/types";
import { recipesHref } from "@/lib/recipes";

import { RecipeCard } from "./recipe-card";

/**
 * What to cook from a pantry. Nothing when there's nothing to recommend or it
 * can't be loaded: it's extra to the pages it's on.
 */
export async function Recommended({
  pantry,
  limit,
  className,
  linkToAll = false,
  haveAll = false,
}: {
  pantry: Pick<Pantry, "pantryId" | "pantryName">;
  limit: number;
  className?: string;
  linkToAll?: boolean;
  /** Only with nothing to buy. */
  haveAll?: boolean;
}) {
  const recipes = await serverTryGet<RecommendedRecipe[]>(
    `/pantries/${encodeURIComponent(pantry.pantryId)}/recipes/recommended`,
    { limit, haveAll: haveAll || undefined },
  );
  if (!recipes || recipes.length === 0) return null;
  return (
    <section aria-labelledby="recommended" className={cn("min-w-0", className)}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div>
          <h2
            id="recommended"
            className="flex items-center gap-2 font-display text-xl font-semibold"
          >
            <Sparkles
              className="size-5 shrink-0 text-primary"
              aria-hidden="true"
            />
            Recommended recipes
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Picked for what&apos;s in {pantry.pantryName}.
          </p>
        </div>
        {linkToAll ? (
          <Link
            href={recipesHref({ pantry: pantry.pantryId })}
            className="rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            More recipes
          </Link>
        ) : null}
      </div>
      <ul
        aria-label="Recommended recipes"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
      >
        {recipes.map((recipe) => (
          <li key={recipe.recipeId}>
            <RecipeCard
              recipe={recipe}
              pantry={pantry.pantryId}
              haveAll={haveAll}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
