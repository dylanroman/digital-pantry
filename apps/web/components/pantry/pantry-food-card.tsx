import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { cn } from "@repo/ui/lib/utils";
import {
  Info,
  Minus,
  PackageOpen,
  Pencil,
  Plus,
  StickyNote,
  Trash2,
} from "lucide-react";

import type { PantryFood } from "@/lib/api/types";
import { compareQuantity, formatQuantity, isLowStock } from "@/lib/decimal";

import {
  CategoryBadge,
  describeServing,
  SourceBadge,
} from "../foods/food-meta";

type PantryFoodCardProps = {
  item: PantryFood;
  /** Short, unless another food here has the same short name. */
  name: string;
  busy: boolean;
  onIncrease: (item: PantryFood) => void;
  onDecrease: (item: PantryFood) => void;
  onEdit: (item: PantryFood) => void;
  onRemove: (item: PantryFood) => void;
  onShowDetails: (item: PantryFood) => void;
};

export function PantryFoodCard({
  item,
  name,
  busy,
  onIncrease,
  onDecrease,
  onEdit,
  onRemove,
  onShowDetails,
}: PantryFoodCardProps) {
  const { food } = item;
  const low = isLowStock(item.quantity);
  const empty = compareQuantity(item.quantity, "0") === 0;
  const headingId = `food-${item.foodId}-name`;
  const serving = describeServing(food);

  return (
    <article
      aria-labelledby={headingId}
      aria-busy={busy || undefined}
      className={cn(
        "relative flex h-full flex-col gap-4 rounded-lg border bg-card p-4 shadow-card transition-opacity sm:p-5",
        low ? "border-warning-border" : "border-border",
        busy && "opacity-70",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <h3 id={headingId} className="text-base font-semibold break-words">
            {/* The whole card opens the details; its other buttons are on top. */}
            <button
              type="button"
              onClick={() => onShowDetails(item)}
              className="cursor-pointer rounded-sm text-left outline-none after:absolute after:inset-0 after:rounded-lg hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {name}
            </button>
          </h3>
          <div className="flex flex-wrap gap-1.5">
            <SourceBadge food={food} />
            {food.brand ? <Badge>{food.brand.brandName}</Badge> : null}
            <CategoryBadge food={food} />
          </div>
        </div>
        <div className="relative z-10 flex shrink-0 gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => onShowDetails(item)}
            aria-label={`Nutrition and details for ${name}`}
          >
            <Info aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => onEdit(item)}
            disabled={busy}
            aria-label={`Edit ${name}`}
          >
            <Pencil aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-destructive hover:bg-destructive-soft hover:text-destructive"
            onClick={() => onRemove(item)}
            disabled={busy}
            aria-label={`Remove ${name} from this pantry`}
          >
            <Trash2 aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div className="relative z-10 flex items-center justify-between gap-3 rounded-md bg-muted/70 p-1.5">
        <Button
          variant="outline"
          size="icon-sm"
          onClick={() => onDecrease(item)}
          disabled={busy}
          aria-label={
            empty
              ? `Remove ${name}`
              : low
                ? `Use the last of ${name}`
                : `Use 1 ${name}`
          }
        >
          <Minus aria-hidden="true" />
        </Button>
        <button
          type="button"
          onClick={() => onEdit(item)}
          disabled={busy}
          className="group min-w-0 cursor-pointer rounded-md px-2 py-0.5 text-center outline-none hover:bg-card focus-visible:ring-3 focus-visible:ring-ring/50"
          aria-label={`Quantity ${formatQuantity(item.quantity)}. Set an exact quantity for ${name}`}
        >
          <span
            aria-live="polite"
            className="font-display text-xl font-semibold tabular-nums"
          >
            {formatQuantity(item.quantity)}
          </span>
          <Pencil
            className="ml-1.5 inline size-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
            aria-hidden="true"
          />
        </button>
        <Button
          variant="outline"
          size="icon-sm"
          onClick={() => onIncrease(item)}
          disabled={busy}
          aria-label={`Add 1 ${name}`}
        >
          <Plus aria-hidden="true" />
        </Button>
      </div>

      <div className="mt-auto space-y-2 text-sm text-muted-foreground">
        {item.notes ? (
          <p className="flex gap-2 rounded-md bg-warning-soft/60 px-2.5 py-1.5 text-foreground">
            <StickyNote
              className="mt-0.5 size-4 shrink-0 text-warning-soft-foreground"
              aria-hidden="true"
            />
            <span className="line-clamp-3 break-words" title={item.notes}>
              <span className="sr-only">Note: </span>
              {item.notes}
            </span>
          </p>
        ) : null}
        <p>{serving ? `Serving: ${serving}` : "No serving size recorded"}</p>
        {low ? (
          <Badge variant="clay">
            <PackageOpen aria-hidden="true" />
            {empty ? "Out of stock" : "Low stock"}
          </Badge>
        ) : null}
      </div>
    </article>
  );
}
