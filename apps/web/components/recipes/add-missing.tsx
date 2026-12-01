"use client";

import { Button } from "@repo/ui/button";
import { Loader2, ShoppingCart } from "lucide-react";

import { useAction } from "@/hooks/use-action";
import { addMissingToGroceries } from "@/lib/actions/recipes";

export function AddMissing({
  pantryId,
  pantryName,
  recipeId,
}: {
  pantryId: string;
  pantryName: string;
  recipeId: string;
}) {
  const { pending, run } = useAction();
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        run(() => addMissingToGroceries(pantryId, recipeId), {
          success: ({ added }) =>
            added.length === 0
              ? "Nothing to add"
              : `Added ${added.length} ${added.length === 1 ? "item" : "items"} to ${pantryName}'s grocery list`,
        })
      }
    >
      {pending ? (
        <Loader2 className="animate-spin" aria-hidden="true" />
      ) : (
        <ShoppingCart aria-hidden="true" />
      )}
      Add missing to grocery list
    </Button>
  );
}
