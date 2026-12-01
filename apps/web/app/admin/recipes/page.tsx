import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/input";
import { cn } from "@repo/ui/lib/utils";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { AdminHeader } from "@/components/admin/admin-header";
import { RecipeReview } from "@/components/admin/recipe-review";
import { adminApi } from "@/lib/admin/api";
import type {
  AdminRecipe,
  AdminRecipeCounts,
  AdminStats,
} from "@/lib/api/types";

export const metadata: Metadata = { title: "Recipes" };

const PAGE_SIZE = 20;
const FILTERS = [
  ["HIDDEN", "Reported"],
  ["REVIEW", "Meat and fish"],
  ["SAMPLE", "Spot check"],
  ["PUBLISHED", "Published"],
  ["HELD", "Held back"],
  ["REMOVED", "Removed"],
] as const;
type Filter = (typeof FILTERS)[number][0];

const ABOUT: Record<Filter, string> = {
  HIDDEN:
    "Hidden because people reported them or rated them badly. Approve to publish them again.",
  REVIEW:
    "Passed every check, but raw meat and fish aren't on the site until you approve them. If the Wikibooks page changes, it needs approving again.",
  SAMPLE:
    "Published recipes nobody has reviewed, in random order. If 60 in a row have no serious problem, you can be about 95% sure fewer than 5% do.",
  PUBLISHED: "On the site.",
  HELD: "Failed an automatic check, so they aren't on the site. Approve to publish one anyway.",
  REMOVED:
    "Taken off the site by an admin. Loading recipes again doesn't bring them back.",
};

export default async function AdminRecipesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; page?: string }>;
}) {
  const params = await searchParams;
  const status: Filter =
    FILTERS.find(([value]) => value === params.status)?.[0] ?? "HIDDEN";
  const q = (params.q ?? "").trim().slice(0, 100);
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const [{ data: stats }, { data: counts }, { data: recipes, meta }] =
    await Promise.all([
      adminApi<AdminStats>("/admin/stats"),
      adminApi<AdminRecipeCounts>("/admin/recipes/counts"),
      adminApi<AdminRecipe[]>("/admin/recipes", {
        query: { status, search: q || undefined, page, pageSize: PAGE_SIZE },
      }),
    ]);
  const count: Record<Filter, number> = {
    HIDDEN: counts.hidden,
    REVIEW: counts.awaitingApproval,
    SAMPLE: counts.published - counts.reviewed,
    PUBLISHED: counts.published,
    HELD: counts.held,
    REMOVED: counts.removed,
  };
  const href = (options: { status?: Filter; page?: number }) => {
    const query = new URLSearchParams({ status: options.status ?? status });
    if (q && !options.status) query.set("q", q);
    if (options.page && options.page > 1) {
      query.set("page", String(options.page));
    }
    return `/admin/recipes?${query.toString()}`;
  };
  const totalPages = meta?.totalPages ?? 1;

  return (
    <>
      <AdminHeader email={stats.email} current="/admin/recipes" />
      <nav aria-label="Show" className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map(([value, label]) => (
          <Link
            key={value}
            href={href({ status: value })}
            aria-current={value === status ? "true" : undefined}
            className={cn(
              "rounded-full border px-4 py-1.5 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              value === status
                ? "border-primary bg-primary text-primary-foreground"
                : "border-input bg-card hover:bg-muted",
            )}
          >
            {label} ({count[value].toLocaleString("en-US")})
          </Link>
        ))}
      </nav>
      <p className="mb-4 max-w-2xl text-sm text-muted-foreground">
        {ABOUT[status]}
      </p>
      <form action="/admin/recipes" className="mb-4 flex gap-2">
        <input type="hidden" name="status" value={status} />
        <Input
          key={q}
          type="search"
          name="q"
          aria-label="Search recipes"
          placeholder="Recipe name"
          defaultValue={q}
          maxLength={100}
        />
        <Button type="submit" variant="outline" className="shrink-0">
          <Search aria-hidden="true" />
          Search
        </Button>
      </form>
      {recipes.length === 0 ? (
        <p className="py-12 text-center text-muted-foreground">
          {q ? `No recipes match “${q}”.` : "None."}
        </p>
      ) : (
        <ul aria-label="Recipes" className="space-y-3">
          {recipes.map((recipe) => (
            <RecipeReview key={recipe.recipeId} recipe={recipe} />
          ))}
        </ul>
      )}
      {totalPages > 1 ? (
        <nav
          aria-label="Pages"
          className="mt-4 flex items-center justify-between gap-3 text-sm text-muted-foreground"
        >
          <p>
            Page {page} of {totalPages}
          </p>
          <div className="flex gap-2">
            {page > 1 ? (
              <Button variant="outline" size="sm" asChild>
                <Link href={href({ page: Math.min(page - 1, totalPages) })}>
                  <ChevronLeft aria-hidden="true" />
                  Previous
                </Link>
              </Button>
            ) : null}
            {page < totalPages ? (
              <Button variant="outline" size="sm" asChild>
                <Link href={href({ page: page + 1 })}>
                  Next
                  <ChevronRight aria-hidden="true" />
                </Link>
              </Button>
            ) : null}
          </div>
        </nav>
      ) : null}
    </>
  );
}
