"use client";

import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/input";
import { NativeSelect } from "@repo/ui/native-select";
import {
  ArrowLeft,
  Crown,
  ReceiptText,
  Search,
  ShoppingBasket,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { useAction } from "@/hooks/use-action";
import { usePreference } from "@/hooks/use-preference";
import {
  consumePantryFood,
  removePantryFood,
  setPantryFoodQuantity,
} from "@/lib/actions/pantries";
import { setPantryView } from "@/lib/actions/preferences";
import type {
  Pantry,
  PantryFood,
  PantryInvite,
  PantryMember,
} from "@/lib/api/types";
import {
  addQuantity,
  compareQuantity,
  formatQuantity,
  isLowStock,
} from "@/lib/decimal";
import { distinctNames, matchesWords, shortName } from "@/lib/food-name";
import type { PantryView } from "@/lib/preferences/preferences";

import { FoodDetailsDialog } from "../foods/food-details-dialog";
import type { FoodLookups } from "../foods/food-fields";
import { AddFoodDialog } from "./add-food-dialog";
import { MembersPanel } from "./members-panel";
import { PantryFoodCard } from "./pantry-food-card";
import { PantryFoodRow } from "./pantry-food-row";
import { PantrySettings } from "./pantry-settings";
import { RemoveItemsDialog } from "./remove-items-dialog";
import { EditItemDialog } from "./edit-item-dialog";
import { SummaryCards, type FoodFilter } from "./summary-cards";
import { ViewToggle } from "./view-toggle";

type SortKey = "name-asc" | "name-desc" | "quantity-desc" | "quantity-asc";

type PantryDashboardProps = {
  pantry: Pantry;
  foods: PantryFood[];
  members: PantryMember[];
  invites: PantryInvite[];
  currentUserId: string;
  lookups: FoodLookups;
  /** The view last chosen here. */
  savedView: PantryView;
  /** Recipes for this pantry. */
  recommended?: ReactNode;
};

type Confirm = { kind: "use-last" | "remove"; item: PantryFood };

export function PantryDashboard({
  pantry,
  foods,
  members,
  invites,
  currentUserId,
  lookups,
  savedView,
  recommended,
}: PantryDashboardProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FoodFilter>("all");
  const [sort, setSort] = useState<SortKey>("name-asc");
  const [categoryId, setCategoryId] = useState("");
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [editing, setEditing] = useState<PantryFood | null>(null);
  const [details, setDetails] = useState<PantryFood | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [view, chooseView] = usePreference(savedView, setPantryView);
  const { pending, run } = useAction();
  const FoodItem = view === "list" ? PantryFoodRow : PantryFoodCard;

  const names = useMemo(
    () => distinctNames(foods.map((item) => item.food)),
    [foods],
  );
  const lowStockCount = useMemo(
    () => foods.filter((f) => isLowStock(f.quantity)).length,
    [foods],
  );
  const existingFoodIds = useMemo(
    () => new Set(foods.map((f) => f.foodId)),
    [foods],
  );
  // Category filter options: the USDA categories present in this pantry.
  const pantryCategories = useMemo(() => {
    const byId = new Map<string, string>();
    for (const item of foods) {
      if (item.food.category) {
        byId.set(
          item.food.category.categoryId,
          item.food.category.categoryName,
        );
      }
    }
    return [...byId.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [foods]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = foods.filter((item) => {
      if (filter === "low-stock" && !isLowStock(item.quantity)) return false;
      if (filter === "usda" && item.food.sourceType !== "USDA_BRANDED")
        return false;
      if (filter === "custom" && item.food.sourceType !== "USER_DEFINED")
        return false;
      if (categoryId && item.food.category?.categoryId !== categoryId) {
        return false;
      }
      if (!q) return true;
      return (
        matchesWords(item.food, q) ||
        (item.food.brand?.brandName.toLowerCase().includes(q) ?? false) ||
        (item.food.category?.categoryName.toLowerCase().includes(q) ?? false) ||
        (item.notes?.toLowerCase().includes(q) ?? false)
      );
    });
    const nameOf = (item: PantryFood) =>
      names.get(item.foodId) ?? item.food.foodName;
    const byName = (a: PantryFood, b: PantryFood) =>
      nameOf(a).localeCompare(nameOf(b), undefined, {
        sensitivity: "base",
      });
    return filtered.sort((a, b) => {
      switch (sort) {
        case "name-desc":
          return byName(b, a);
        case "quantity-desc":
          return compareQuantity(b.quantity, a.quantity) || byName(a, b);
        case "quantity-asc":
          return compareQuantity(a.quantity, b.quantity) || byName(a, b);
        default:
          return byName(a, b);
      }
    });
  }, [foods, names, query, filter, sort, categoryId]);

  function withBusy(item: PantryFood, fn: () => void) {
    setBusyId(item.foodId);
    fn();
  }

  function increase(item: PantryFood) {
    withBusy(item, () =>
      run(() =>
        setPantryFoodQuantity(
          pantry.pantryId,
          item.foodId,
          addQuantity(item.quantity, "1"),
        ),
      ),
    );
  }

  function decrease(item: PantryFood) {
    if (compareQuantity(item.quantity, "0") === 0) {
      setConfirm({ kind: "remove", item });
    } else if (compareQuantity(item.quantity, "1") <= 0) {
      setConfirm({ kind: "use-last", item });
    } else {
      withBusy(item, () =>
        run(() => consumePantryFood(pantry.pantryId, item.foodId, "1")),
      );
    }
  }

  function onConfirm() {
    if (!confirm) return;
    const { item } = confirm;
    if (confirm.kind === "use-last") {
      withBusy(item, () =>
        run(
          () => consumePantryFood(pantry.pantryId, item.foodId, item.quantity),
          {
            success: `Used up ${shortName(item.food)}. It's been removed from the pantry.`,
          },
        ),
      );
    } else {
      withBusy(item, () =>
        run(() => removePantryFood(pantry.pantryId, item.foodId), {
          success: `Removed ${shortName(item.food)}`,
        }),
      );
    }
    setConfirm(null);
  }

  return (
    <>
      <PageHeader
        eyebrow={
          <Link
            href="/pantries"
            className="inline-flex items-center gap-1.5 rounded-sm hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            All pantries
          </Link>
        }
        title={pantry.pantryName}
        description={
          pantry.role === "OWNER" ? (
            <span className="inline-flex items-center gap-1.5">
              <Crown className="size-4" aria-hidden="true" /> You own this
              pantry
            </span>
          ) : (
            "You're a member of this pantry"
          )
        }
        actions={
          <>
            {pantry.role === "OWNER" ? (
              <PantrySettings pantry={pantry} />
            ) : null}
            <RemoveItemsDialog
              pantryId={pantry.pantryId}
              pantryName={pantry.pantryName}
              foods={foods}
            />
            <Button variant="outline" asChild>
              <Link href={`/pantries/${pantry.pantryId}/receipt`}>
                <ReceiptText aria-hidden="true" />
                Scan receipt
              </Link>
            </Button>
            <AddFoodDialog
              pantryId={pantry.pantryId}
              pantryName={pantry.pantryName}
              foods={foods}
              existingFoodIds={existingFoodIds}
              lookups={lookups}
            />
          </>
        }
      />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-6">
          <SummaryCards
            total={foods.length}
            lowStock={lowStockCount}
            members={members.length}
            activeFilter={filter}
            onSelectFilter={setFilter}
            onShowMembers={() =>
              document
                .getElementById("members")
                ?.scrollIntoView({ behavior: "smooth", block: "start" })
            }
          />

          {foods.length === 0 ? (
            <EmptyState
              icon={<ShoppingBasket aria-hidden="true" />}
              title="This pantry is empty"
              description="Add foods from the USDA database, a barcode, a receipt or your voice, or create your own."
              action={
                <AddFoodDialog
                  pantryId={pantry.pantryId}
                  pantryName={pantry.pantryName}
                  foods={foods}
                  existingFoodIds={existingFoodIds}
                  lookups={lookups}
                />
              }
            />
          ) : (
            <>
              <div className="space-y-3">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    type="search"
                    aria-label="Search this pantry"
                    placeholder="Search name, brand, category, or notes"
                    className="pl-9"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
                  <NativeSelect
                    aria-label="Show"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value as FoodFilter)}
                  >
                    <option value="all">All foods</option>
                    <option value="low-stock">Low stock</option>
                    <option value="usda">USDA foods</option>
                    <option value="custom">Custom foods</option>
                  </NativeSelect>
                  <NativeSelect
                    aria-label="Category"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                  >
                    <option value="">All categories</option>
                    {pantryCategories.map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </NativeSelect>
                  <NativeSelect
                    aria-label="Sort by"
                    value={sort}
                    onChange={(e) => setSort(e.target.value as SortKey)}
                  >
                    <option value="name-asc">Name (A–Z)</option>
                    <option value="name-desc">Name (Z–A)</option>
                    <option value="quantity-desc">Most first</option>
                    <option value="quantity-asc">Least first</option>
                  </NativeSelect>
                  <ViewToggle view={view} onChange={chooseView} />
                </div>
              </div>

              {visible.length === 0 ? (
                <p className="py-12 text-center text-muted-foreground">
                  No foods match these filters.{" "}
                  <button
                    type="button"
                    className="font-medium text-primary underline-offset-4 hover:underline"
                    onClick={() => {
                      setQuery("");
                      setFilter("all");
                      setCategoryId("");
                    }}
                  >
                    Clear filters
                  </button>
                </p>
              ) : (
                <ul
                  className={
                    view === "list"
                      ? "divide-y divide-border overflow-hidden rounded-lg border border-border bg-card shadow-card"
                      : "grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
                  }
                  aria-label="Foods in this pantry"
                >
                  {visible.map((item) => (
                    <li key={item.foodId}>
                      <FoodItem
                        item={item}
                        name={names.get(item.foodId) ?? item.food.foodName}
                        busy={pending && busyId === item.foodId}
                        onIncrease={increase}
                        onDecrease={decrease}
                        onEdit={setEditing}
                        onRemove={(i) =>
                          setConfirm({ kind: "remove", item: i })
                        }
                        onShowDetails={setDetails}
                      />
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-sm text-muted-foreground">
                Showing {visible.length} of {foods.length}{" "}
                {foods.length === 1 ? "food" : "foods"}
                {lowStockCount > 0 ? (
                  <>
                    {" "}
                    · <Badge variant="clay">{lowStockCount} low</Badge>
                  </>
                ) : null}
              </p>
            </>
          )}
          {recommended}
        </div>

        <aside className="min-w-0">
          <MembersPanel
            pantry={pantry}
            members={members}
            invites={invites}
            currentUserId={currentUserId}
          />
        </aside>
      </div>

      <EditItemDialog
        pantryId={pantry.pantryId}
        item={editing}
        onClose={() => setEditing(null)}
      />
      <FoodDetailsDialog
        food={details?.food ?? null}
        onClose={() => setDetails(null)}
      />
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => (open ? null : setConfirm(null))}
        onConfirm={onConfirm}
        title={
          confirm?.kind === "use-last"
            ? `Use the last of ${shortName(confirm.item.food)}?`
            : `Remove ${confirm ? shortName(confirm.item.food) : "this food"}?`
        }
        description={
          confirm?.kind === "use-last"
            ? `This uses the remaining ${formatQuantity(confirm.item.quantity)} and moves it to the grocery list.`
            : "It will be taken out of this pantry and added to the grocery list. The food stays in the catalog."
        }
        confirmLabel={confirm?.kind === "use-last" ? "Use it up" : "Remove"}
        cancelLabel="Keep it"
      />
    </>
  );
}
