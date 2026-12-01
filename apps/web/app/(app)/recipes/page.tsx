import { Button } from "@repo/ui/button";
import { ChefHat, ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { RecipeCard } from "@/components/recipes/recipe-card";
import { RecipeFilters } from "@/components/recipes/recipe-filters";
import { Recommended } from "@/components/recipes/recommended";
import { serverGetAll, serverGetPage } from "@/lib/api/server";
import type { Pantry, RecipeSummary } from "@/lib/api/types";
import { HAVE_ALL, recipesHref } from "@/lib/recipes";

export const metadata: Metadata = { title: "Recipes" };

const PAGE_SIZE = 24;
const RECOMMENDED = 6;

export default async function RecipesPage({
  searchParams,
}: {
  searchParams: Promise<{
    pantry?: string;
    q?: string;
    page?: string;
    have?: string;
  }>;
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
  // Without a pantry there's nothing to have.
  const haveAll = chosen !== undefined && params.have === HAVE_ALL;
  const { items, meta } = await serverGetPage<RecipeSummary>("/recipes", {
    pantryId: chosen?.pantryId,
    search: q || undefined,
    haveAll: haveAll || undefined,
    page,
    pageSize: PAGE_SIZE,
  });

  return (
    <>
      <PageHeader
        title="Recipes"
        description={
          chosen
            ? `What you can make from ${chosen.pantryName}. All recipes are sorted by how much of each you have.`
            : "Choose a pantry to see what you can make from it."
        }
      />
      <RecipeFilters
        pantries={pantries}
        pantry={pantry}
        query={q}
        haveAll={haveAll}
      />

      {/* On the first page, unless they're looking for something, or it would
          only repeat a short list. */}
      {chosen &&
      !q &&
      page === 1 &&
      items.length > 0 &&
      (!haveAll || meta.totalItems > RECOMMENDED) ? (
        <Recommended
          pantry={chosen}
          limit={RECOMMENDED}
          haveAll={haveAll}
          className="mb-10"
        />
      ) : null}

      <h2
        className={
          items.length > 0
            ? "mb-4 font-display text-xl font-semibold"
            : "sr-only"
        }
      >
        {q
          ? "Search results"
          : haveAll
            ? "Recipes you have everything for"
            : "All recipes"}
      </h2>
      {items.length === 0 ? (
        <EmptyState
          icon={<ChefHat aria-hidden="true" />}
          title={
            haveAll
              ? "Nothing without shopping"
              : q
                ? "No recipes found"
                : "No recipes yet"
          }
          description={
            chosen && haveAll
              ? `${chosen.pantryName} doesn't have everything for any recipe${q ? ` matching “${q}”` : ""}.`
              : q
                ? `No recipe names match “${q}”.`
                : "Recipes haven't been added to this site yet."
          }
          action={
            haveAll ? (
              <Button variant="outline" asChild>
                <Link href={recipesHref({ pantry, q })}>
                  Show recipes that need shopping
                </Link>
              </Button>
            ) : null
          }
        />
      ) : (
        <ul
          aria-label="Recipes"
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          {items.map((recipe) => (
            <li key={recipe.recipeId}>
              <RecipeCard recipe={recipe} pantry={pantry} haveAll={haveAll} />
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
                    haveAll,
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
                <Link
                  href={recipesHref({
                    pantry,
                    q,
                    haveAll,
                    page: meta.page + 1,
                  })}
                >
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
