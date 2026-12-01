import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { cn } from "@repo/ui/lib/utils";
import { PackageOpen, Pencil, StickyNote, Trash2 } from "lucide-react";

import { isLowStock } from "@/lib/decimal";

import { describeServing } from "../foods/food-meta";
import {
  isOut,
  QuantityStepper,
  type PantryFoodProps,
} from "./quantity-stepper";

/** A food in the list view: like its card, on one line. */
export function PantryFoodRow({
  item,
  name,
  busy,
  onIncrease,
  onDecrease,
  onEdit,
  onRemove,
  onShowDetails,
}: PantryFoodProps) {
  const { food } = item;
  const serving = describeServing(food);
  const headingId = `food-${item.foodId}-name`;
  const about = [
    food.sourceType === "USER_DEFINED" ? "Custom" : null,
    food.brand?.brandName,
    food.category?.categoryName,
    serving ? `Serving: ${serving}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <article
      aria-labelledby={headingId}
      aria-busy={busy || undefined}
      className={cn(
        "relative flex items-center gap-3 px-3 py-2.5 transition-opacity sm:px-4",
        busy && "opacity-70",
      )}
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h3
            id={headingId}
            className="min-w-0 text-sm font-semibold break-words sm:text-base"
          >
            {/* The whole row opens the details; its other buttons are on top. */}
            <button
              type="button"
              onClick={() => onShowDetails(item)}
              className="cursor-pointer rounded-sm text-left outline-none after:absolute after:inset-0 hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {name}
            </button>
          </h3>
          {isLowStock(item.quantity) ? (
            <Badge variant="clay">
              <PackageOpen aria-hidden="true" />
              {isOut(item) ? "Out of stock" : "Low stock"}
            </Badge>
          ) : null}
        </div>
        {about ? (
          <p className="truncate text-xs text-muted-foreground" title={about}>
            {about}
          </p>
        ) : null}
        {item.notes ? (
          <p className="flex gap-1.5 text-xs" title={item.notes}>
            <StickyNote
              className="mt-0.5 size-3 shrink-0 text-warning-soft-foreground"
              aria-hidden="true"
            />
            <span className="truncate">
              <span className="sr-only">Note: </span>
              {item.notes}
            </span>
          </p>
        ) : null}
      </div>
      <QuantityStepper
        compact
        className="relative z-10 shrink-0 gap-1"
        item={item}
        name={name}
        busy={busy}
        onIncrease={onIncrease}
        onDecrease={onDecrease}
        onEdit={onEdit}
      />
      <div className="relative z-10 flex shrink-0 gap-1 max-sm:-ml-2">
        {/* On phones, pressing the quantity edits it. */}
        <Button
          variant="ghost"
          size="icon-sm"
          className="max-sm:hidden"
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
    </article>
  );
}
