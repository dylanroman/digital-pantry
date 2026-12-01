import { Button } from "@repo/ui/button";
import { cn } from "@repo/ui/lib/utils";
import { Minus, Pencil, Plus } from "lucide-react";

import type { PantryFood } from "@/lib/api/types";
import { compareQuantity, formatQuantity, isLowStock } from "@/lib/decimal";

export interface PantryFoodProps {
  item: PantryFood;
  /** Short, unless another food here has the same short name. */
  name: string;
  busy: boolean;
  onIncrease: (item: PantryFood) => void;
  onDecrease: (item: PantryFood) => void;
  onEdit: (item: PantryFood) => void;
  onRemove: (item: PantryFood) => void;
  onShowDetails: (item: PantryFood) => void;
}

export function isOut(item: PantryFood): boolean {
  return compareQuantity(item.quantity, "0") === 0;
}

/** −1, the quantity (press to edit) and +1. */
export function QuantityStepper({
  item,
  name,
  busy,
  onIncrease,
  onDecrease,
  onEdit,
  compact = false,
  className,
}: Pick<
  PantryFoodProps,
  "item" | "name" | "busy" | "onIncrease" | "onDecrease" | "onEdit"
> & { compact?: boolean; className?: string }) {
  const quantity = formatQuantity(item.quantity);
  return (
    <div
      className={cn("flex items-center justify-between rounded-md", className)}
    >
      <Button
        variant="outline"
        size="icon-sm"
        onClick={() => onDecrease(item)}
        disabled={busy}
        aria-label={
          isOut(item)
            ? `Remove ${name}`
            : isLowStock(item.quantity)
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
        className={cn(
          "group min-w-0 cursor-pointer rounded-md py-0.5 text-center outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          compact
            ? "min-w-10 px-1.5 hover:bg-muted sm:min-w-16"
            : "px-2 hover:bg-card",
        )}
        aria-label={`Quantity ${quantity}. Set an exact quantity for ${name}`}
      >
        <span
          aria-live="polite"
          className={cn(
            "font-display font-semibold tabular-nums",
            compact ? "text-lg" : "text-xl",
          )}
        >
          {quantity}
        </span>
        {compact ? null : (
          <Pencil
            className="ml-1.5 inline size-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
            aria-hidden="true"
          />
        )}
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
  );
}
