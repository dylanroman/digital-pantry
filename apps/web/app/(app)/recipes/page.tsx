import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { ChefHat, ChevronLeft, ChevronRight, Clock, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { RecipeFilters } from "@/components/recipes/recipe-filters";
import { Stars } from "@/components/recipes/stars";
import { serverGetAll, serverGetPage } from "@/lib/api/server";
import type { Pantry, RecipeSummary } from "@/lib/api/types";
import { haveText, recipesHref } from "@/lib/recipes";

export const metadata: Metadata = { title: "Recipes" };

const PAGE_SIZE = 24;

export default async function RecipesPage({
  searchParams,
}: {
  searchParams: Promise<{ pantry?: string; q?: string; page?: string }>;
}) {
  const params = await searchParams;
  const q = (params.q ?? "").trim().slice(0, 100);
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const pantries = await serverGetAll<Pantry>("/pantries", {
    sortBy: "pantryName",
  });
  // A pantry of yours from the link, or your first one.
  const chosen =
    params.pantry === "none"
      ? undefined
      : (pantries.find((p) => p.pantryId === params.pantry) ?? pantries[0]);
  const pantry = chosen?.pantryId ?? "none";
  const { items, meta } = await serverGetPage<RecipeSummary>("/recipes", {
    pantryId: chosen?.pantryId,
    search: q || undefined,
    page,
    pageSize: PAGE_SIZE,
  });

  return (
    <>
      <PageHeader
        title="Recipes"
        description={
          chosen
            ? `What you can make from ${chosen.pantryName}, closest first.`
            : "Choose a pantry to see what you can make from it."
        }
      />
      <RecipeFilters pantries={pantries} pantry={pantry} query={q} />

      {items.length === 0 ? (
        <EmptyState
          icon={<ChefHat aria-hidden="true" />}
          title={q ? "No recipes found" : "No recipes yet"}
          description={
            q
              ? `No recipe names match “${q}”.`
              : "Recipes haven't been added to this site yet."
          }
        />
      ) : (
        <ul
          aria-label="Recipes"
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          {items.map((recipe) => (
            <li key={recipe.recipeId}>
              <Link
                href={`/recipes/${recipe.recipeId}?pantry=${pantry}`}
                className="flex h-full flex-col gap-2 rounded-lg border border-border bg-card p-4 shadow-card transition-colors outline-none hover:border-input focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <h2 className="font-display text-lg font-semibold break-words">
                  {recipe.title}
                </h2>
                {recipe.haveCount === null ? null : (
                  <p>
                    <Badge
                      variant={
                        recipe.haveCount >= recipe.requiredCount
                          ? "success"
                          : undefined
                      }
                    >
                      {haveText(recipe.haveCount, recipe.requiredCount)}
                    </Badge>
                  </p>
                )}
                {recipe.description ? (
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
            </li>
          ))}
        </ul>
      )}

      {meta.totalPages > 1 ? (
        <nav
          aria-label="Pages"
          className="mt-6 flex items-center justify-between gap-3 text-sm text-muted-foreground"
        >
          <p>
            Page {meta.page} of {meta.totalPages} ·{" "}
            {meta.totalItems.toLocaleString("en-US")} recipes
          </p>
          <div className="flex gap-2">
            {meta.page > 1 ? (
              <Button variant="outline" size="sm" asChild>
                <Link
                  href={recipesHref({
                    pantry,
                    q,
                    page: Math.min(meta.page - 1, meta.totalPages),
                  })}
                >
                  <ChevronLeft aria-hidden="true" />
                  Previous
                </Link>
              </Button>
            ) : null}
            {meta.page < meta.totalPages ? (
              <Button variant="outline" size="sm" asChild>
                <Link href={recipesHref({ pantry, q, page: meta.page + 1 })}>
                  Next
                  <ChevronRight aria-hidden="true" />
                </Link>
              </Button>
            ) : null}
          </div>
        </nav>
      ) : null}

      <p className="mt-8 text-sm text-muted-foreground">
        Recipes are from the{" "}
        <a
          href="https://en.wikibooks.org/wiki/Cookbook:Table_of_Contents"
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-4"
        >
          Wikibooks Cookbook
        </a>{" "}
        by its contributors,{" "}
        <a
          href="https://creativecommons.org/licenses/by-sa/4.0/"
          target="_blank"
          rel="license noreferrer"
          className="underline underline-offset-4"
        >
          CC BY-SA 4.0
        </a>
        . Wikibooks doesn&apos;t endorse Digital Pantry. Ratings are from
        Digital Pantry users.
      </p>
    </>
  );
}
