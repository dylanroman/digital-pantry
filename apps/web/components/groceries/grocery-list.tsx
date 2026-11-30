"use client";

import { Button } from "@repo/ui/button";
import { toast } from "@repo/ui/toaster";
import { cn } from "@repo/ui/lib/utils";
import { ShoppingCart, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useOptimistic, useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { useAction } from "@/hooks/use-action";
import {
  removeAllGroceryItems,
  removeGroceryItem,
  setGroceryItemChecked,
} from "@/lib/actions/groceries";
import type { GroceryItem } from "@/lib/api/types";

/** Each pantry's grocery list, shared with its members. */
export function GroceryList({ items }: { items: GroceryItem[] }) {
  if (items.length === 0) {
    return (
      <EmptyState
        icon={<ShoppingCart aria-hidden="true" />}
        title="Nothing to buy"
        description="When you use up or remove a food from a pantry, it shows up here."
        action={
          <Button variant="outline" asChild>
            <Link href="/pantries">Go to your pantries</Link>
          </Button>
        }
      />
    );
  }

  const byPantry = new Map<string, GroceryItem[]>();
  for (const item of items) {
    const group = byPantry.get(item.pantryId);
    if (group) group.push(item);
    else byPantry.set(item.pantryId, [item]);
  }
  return (
    <div className="max-w-3xl space-y-8">
      {[...byPantry].map(([pantryId, group]) => (
        <PantryGroceries key={pantryId} pantryId={pantryId} items={group} />
      ))}
    </div>
  );
}

function PantryGroceries({
  pantryId,
  items,
}: {
  pantryId: string;
  items: GroceryItem[];
}) {
  const headingId = useId();
  const [confirming, setConfirming] = useState(false);
  const { pending, run } = useAction();
  const pantryName = items[0]?.pantryName ?? "";
  const count = `${items.length} ${items.length === 1 ? "item" : "items"}`;

  return (
    <section aria-labelledby={headingId}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2
          id={headingId}
          className="min-w-0 font-display text-xl font-semibold break-words"
        >
          {pantryName}
        </h2>
        <Button
          size="sm"
          variant="outline"
          className="shrink-0 text-destructive hover:bg-destructive-soft hover:text-destructive"
          aria-label={`Remove all from ${pantryName}'s grocery list`}
          disabled={pending}
          onClick={() => setConfirming(true)}
        >
          <Trash2 aria-hidden="true" />
          Remove all
        </Button>
      </div>
      <ul
        aria-label={`Groceries for ${pantryName}`}
        className="divide-y divide-border rounded-lg border border-border bg-card shadow-card"
      >
        {items.map((item) => (
          <GroceryRow key={item.foodId} item={item} disabled={pending} />
        ))}
      </ul>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Remove all ${count}?`}
        description={`This clears ${pantryName}'s grocery list for everyone in the pantry, including items that aren't checked off. The pantry itself doesn't change.`}
        confirmLabel="Remove all"
        cancelLabel="Keep them"
        onConfirm={() => {
          setConfirming(false);
          run(() => removeAllGroceryItems(pantryId), {
            success: `Cleared ${pantryName}'s grocery list`,
          });
        }}
      />
    </section>
  );
}

function GroceryRow({
  item,
  disabled,
}: {
  item: GroceryItem;
  disabled: boolean;
}) {
  const router = useRouter();
  const id = useId();
  const checking = useAction();
  const removing = useAction();
  // Ticks right away; goes back if saving fails.
  const [checked, setChecked] = useOptimistic(item.checked);
  const { pantryId, foodId, food } = item;

  // Someone else in the pantry may have taken it off the list.
  function onError(failure: { error: string }) {
    toast.error(failure.error);
    router.refresh();
  }

  return (
    <li className="flex items-center gap-2 pr-2">
      <label
        htmlFor={id}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-3 pl-4"
      >
        <input
          id={id}
          type="checkbox"
          className="size-5 shrink-0 accent-[var(--color-primary)]"
          checked={checked}
          disabled={disabled || removing.pending}
          onChange={(event) => {
            const next = event.target.checked;
            checking.run(
              () => {
                setChecked(next);
                return setGroceryItemChecked(pantryId, foodId, next);
              },
              { onError },
            );
          }}
        />
        <span
          className={cn(
            "min-w-0 break-words",
            checked && "text-muted-foreground line-through",
          )}
        >
          <span className="font-medium">{food.foodName}</span>
          {food.brand ? (
            <span className="text-sm text-muted-foreground">
              {" "}
              · {food.brand.brandName}
            </span>
          ) : null}
        </span>
      </label>
      <Button
        size="sm"
        variant="ghost"
        className="shrink-0"
        aria-label={`Remove ${food.foodName} from the grocery list`}
        disabled={disabled || removing.pending}
        onClick={() =>
          removing.run(() => removeGroceryItem(pantryId, foodId), {
            onError,
          })
        }
      >
        <X aria-hidden="true" />
        Remove
      </Button>
    </li>
  );
}
