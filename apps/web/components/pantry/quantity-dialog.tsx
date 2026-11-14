"use client";

import { Button } from "@repo/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import { Input } from "@repo/ui/input";
import { Loader2 } from "lucide-react";
import { useState } from "react";

import { FormField } from "@/components/form-field";
import { useAction } from "@/hooks/use-action";
import { setPantryFoodQuantity } from "@/lib/actions/pantries";
import type { PantryFood } from "@/lib/api/types";
import { formatQuantity, isValidQuantity } from "@/lib/decimal";

export function QuantityDialog({
  pantryId,
  item,
  onClose,
}: {
  pantryId: string;
  item: PantryFood | null;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={item !== null}
      onOpenChange={(open) => (open ? null : onClose())}
    >
      <DialogContent>
        {item ? (
          <QuantityForm
            key={item.foodId}
            pantryId={pantryId}
            item={item}
            onClose={onClose}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function QuantityForm({
  pantryId,
  item,
  onClose,
}: {
  pantryId: string;
  item: PantryFood;
  onClose: () => void;
}) {
  const [value, setValue] = useState(formatQuantity(item.quantity));
  const [error, setError] = useState<string>();
  const { pending, run } = useAction();

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const quantity = value.trim();
        if (!isValidQuantity(quantity)) {
          setError("Use a number ≥ 0 with up to 3 decimal places.");
          return;
        }
        run(() => setPantryFoodQuantity(pantryId, item.foodId, quantity), {
          success: `Updated ${item.food.foodName}`,
          onSuccess: onClose,
          onError: (failure) =>
            setError(failure.fieldErrors?.quantity ?? failure.error),
        });
      }}
    >
      <DialogHeader>
        <DialogTitle>Set quantity</DialogTitle>
        <DialogDescription>
          How much {item.food.foodName} is in the pantry? You can use decimals,
          like 2.5.
        </DialogDescription>
      </DialogHeader>
      <FormField id="exact-quantity" label="Quantity" error={error}>
        <Input
          inputMode="decimal"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoFocus
          required
        />
      </FormField>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? (
            <Loader2 className="animate-spin" aria-hidden="true" />
          ) : null}
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}
