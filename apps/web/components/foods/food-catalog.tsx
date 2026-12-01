"use client";

import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/input";
import { NativeSelect } from "@repo/ui/native-select";
import {
  Apple,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Search,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { useAction } from "@/hooks/use-action";
import { deleteFood } from "@/lib/actions/foods";
import type { FoodSummary, PaginationMeta } from "@/lib/api/types";
import { distinctNames, shortName } from "@/lib/food-name";

import { FoodDetailsDialog } from "./food-details-dialog";
import { FoodEditorDialog } from "./food-editor-dialog";
import type { FoodLookups } from "./food-fields";
import { CategoryBadge, describeServing, SourceBadge } from "./food-meta";

type FoodCatalogProps = {
  foods: FoodSummary[];
  meta: PaginationMeta;
  query: string;
  show: "all" | "mine" | "usda";
  categoryId: string;
  currentUserId: string;
  lookups: FoodLookups;
};

export function FoodCatalog({
  foods,
  meta,
  query,
  show,
  categoryId,
  currentUserId,
  lookups,
}: FoodCatalogProps) {
  const [details, setDetails] = useState<FoodSummary | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<FoodSummary | null>(null);
  const { pending, run } = useAction();
  const names = distinctNames(foods);

  const pageHref = (page: number) => {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (show !== "all") params.set("show", show);
    if (categoryId) params.set("category", categoryId);
    if (page > 1) params.set("page", String(page));
    const qs = params.toString();
    return qs ? `/foods?${qs}` : "/foods";
  };

  return (
    <div className="space-y-5">
      {/* A plain GET form: filters live in the URL, so results are shareable and work without JS. */}
      <form
        action="/foods"
        className="flex flex-col gap-3 sm:flex-row"
        role="search"
      >
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            name="q"
            aria-label="Search foods"
            placeholder="Search foods"
            className="pl-9"
            defaultValue={query}
            maxLength={100}
          />
        </div>
        <NativeSelect name="show" aria-label="Show" defaultValue={show}>
          <option value="all">All foods</option>
          <option value="mine">Created by me</option>
          <option value="usda">USDA foods</option>
        </NativeSelect>
        <NativeSelect
          name="category"
          aria-label="Category"
          defaultValue={categoryId}
        >
          <option value="">All categories</option>

          {lookups.categories.map((c) => (
            <option key={c.categoryId} value={c.categoryId}>
              {c.categoryName}
            </option>
          ))}
        </NativeSelect>
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>

      {foods.length === 0 ? (
        <EmptyState
          icon={<Apple aria-hidden="true" />}
          title={
            query
              ? "No foods found"
              : show === "mine"
                ? "You haven't created any foods"
                : "No foods yet"
          }
          description={
            query
              ? `Nothing matches “${query}”. Try another search or add it from a pantry using its USDA ID.`
              : "Create a custom food, or add USDA foods to a pantry by their FoodData Central ID."
          }
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {foods.map((food) => {
            const mine = food.createdBy === currentUserId;
            const serving = describeServing(food);
            const name = names.get(food.foodId) ?? food.foodName;
            return (
              <li
                key={food.foodId}
                className="relative flex flex-col gap-3 rounded-lg border border-border bg-card p-4 shadow-card"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setDetails(food)}
                    className="min-w-0 cursor-pointer rounded-sm text-left font-semibold after:absolute after:inset-0 after:rounded-lg break-words outline-none hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    {name}
                  </button>
                  {mine ? (
                    <div className="relative z-10 flex shrink-0 gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => setEditingId(food.foodId)}
                        aria-label={`Edit ${name}`}
                      >
                        <Pencil aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="text-destructive hover:bg-destructive-soft hover:text-destructive"
                        onClick={() => setDeleting(food)}
                        disabled={pending}
                        aria-label={`Delete ${name}`}
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    </div>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <SourceBadge food={food} />
                  {food.brand ? <Badge>{food.brand.brandName}</Badge> : null}
                  <CategoryBadge food={food} />
                  {mine ? <Badge variant="clay">Yours</Badge> : null}
                </div>
                <p className="mt-auto text-sm text-muted-foreground">
                  {serving ? `Serving: ${serving}` : "No serving size recorded"}
                  {food.fdcId ? ` · FDC ${food.fdcId}` : ""}
                </p>
              </li>
            );
          })}
        </ul>
      )}

      {meta.totalPages > 1 ? (
        <nav
          aria-label="Pagination"
          className="flex items-center justify-between gap-3"
        >
          <p className="text-sm text-muted-foreground">
            Page {meta.page} of {meta.totalPages} · {meta.totalItems} foods
          </p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              asChild={meta.page > 1}
              disabled={meta.page <= 1}
            >
              {meta.page > 1 ? (
                <Link href={pageHref(meta.page - 1)}>
                  <ChevronLeft aria-hidden="true" />
                  Previous
                </Link>
              ) : (
                <span>
                  <ChevronLeft aria-hidden="true" />
                  Previous
                </span>
              )}
            </Button>
            <Button
              variant="outline"
              size="sm"
              asChild={meta.page < meta.totalPages}
              disabled={meta.page >= meta.totalPages}
            >
              {meta.page < meta.totalPages ? (
                <Link href={pageHref(meta.page + 1)}>
                  Next
                  <ChevronRight aria-hidden="true" />
                </Link>
              ) : (
                <span>
                  Next
                  <ChevronRight aria-hidden="true" />
                </span>
              )}
            </Button>
          </div>
        </nav>
      ) : null}

      <FoodDetailsDialog food={details} onClose={() => setDetails(null)} />
      <FoodEditorDialog
        open={editingId !== null}
        foodId={editingId}
        lookups={lookups}
        onClose={() => setEditingId(null)}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => (open ? null : setDeleting(null))}
        title={`Delete ${deleting ? shortName(deleting) : "this food"}?`}
        description="This deletes the food and its nutrition data. Foods that are still in a pantry can't be deleted; remove them from every pantry first."
        confirmLabel="Delete food"
        onConfirm={() => {
          const food = deleting;
          setDeleting(null);
          if (food)
            run(() => deleteFood(food.foodId), {
              success: `Deleted ${shortName(food)}`,
            });
        }}
      />
    </div>
  );
}
