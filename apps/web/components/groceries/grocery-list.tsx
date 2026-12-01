"use client";

import { Button } from "@repo/ui/button";
import { toast } from "@repo/ui/toaster";
import { cn } from "@repo/ui/lib/utils";
import { Info, ShoppingCart, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useOptimistic, useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { FoodDetailsDialog } from "@/components/foods/food-details-dialog";
import { useAction } from "@/hooks/use-action";
import {
  removeAllGroceryItems,
  removeGroceryItem,
  setGroceryItemChecked,
} from "@/lib/actions/groceries";
import type { FoodSummary, GroceryKind } from "@/lib/api/types";

/** A food that ran out, or an ingredient a recipe needs. */
export interface GroceryEntry {
  pantryId: string;
  pantryName: string;
  kind: GroceryKind;
  id: string;
  name: string;
  /** For its details; ingredients have none. */
  food: FoodSummary | null;
  /** Brand, or why it's here. */
  detail: string | null;
  checked: boolean;
}

/** Each pantry's grocery list, shared with its members. */
export function GroceryList({ items }: { items: GroceryEntry[] }) {
  if (items.length === 0) {
    return (
      <EmptyState
        icon={<ShoppingCart aria-hidden="true" />}
        title="Nothing to buy"
        description="Foods you use up or remove from a pantry show up here, and so do ingredients you add from recipes."
        action={
          <Button variant="outline" asChild>
            <Link href="/pantries">Go to your pantries</Link>
          </Button>
        }
      />
    );
  }

  const byPantry = new Map<string, GroceryEntry[]>();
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
  items: GroceryEntry[];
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
          <GroceryRow
            key={`${item.kind}:${item.id}`}
            item={item}
            disabled={pending}
          />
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
  item: GroceryEntry;
  disabled: boolean;
}) {
  const router = useRouter();
  const id = useId();
  const checking = useAction();
  const removing = useAction();
  // Ticks right away; goes back if saving fails.
  const [checked, setChecked] = useOptimistic(item.checked);
  const { pantryId, kind, id: itemId, name, food, detail } = item;
  const [showing, setShowing] = useState(false);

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
                return setGroceryItemChecked(pantryId, kind, itemId, next);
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
          <span className="font-medium">{name}</span>
          {detail ? (
            <span className="text-sm text-muted-foreground"> · {detail}</span>
          ) : null}
        </span>
      </label>
      {food ? (
        <>
          <Button
            size="icon-sm"
            variant="ghost"
            className="shrink-0"
            aria-label={`Details of ${name}`}
            onClick={() => setShowing(true)}
          >
            <Info aria-hidden="true" />
          </Button>
          <FoodDetailsDialog
            food={showing ? food : null}
            onClose={() => setShowing(false)}
          />
        </>
      ) : null}
      <Button
        size="sm"
        variant="ghost"
        className="shrink-0"
        aria-label={`Remove ${name} from the grocery list`}
        disabled={disabled || removing.pending}
        onClick={() =>
          removing.run(() => removeGroceryItem(pantryId, kind, itemId), {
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
