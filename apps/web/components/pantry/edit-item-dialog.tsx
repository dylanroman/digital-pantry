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
import { Textarea } from "@repo/ui/textarea";
import { Loader2 } from "lucide-react";
import { useState } from "react";

import { FormField } from "@/components/form-field";
import { useAction } from "@/hooks/use-action";
import type { FieldErrors } from "@/lib/action-result";
import { updatePantryFood } from "@/lib/actions/pantries";
import type { PantryFood } from "@/lib/api/types";
import { formatQuantity, isValidQuantity } from "@/lib/decimal";
import { shortName } from "@/lib/food-name";
import { MAX_NOTE_LENGTH } from "@/lib/limits";

/** Edit a pantry item's quantity and note. */
export function EditItemDialog({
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
          <EditItemForm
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

function EditItemForm({
  pantryId,
  item,
  onClose,
}: {
  pantryId: string;
  item: PantryFood;
  onClose: () => void;
}) {
  const [quantity, setQuantity] = useState(formatQuantity(item.quantity));
  const [notes, setNotes] = useState(item.notes ?? "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const { pending, run } = useAction();

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const q = quantity.trim();
        if (!isValidQuantity(q)) {
          setErrors({
            quantity: "Use a number ≥ 0 with up to 3 decimal places.",
          });
          return;
        }
        const changes: { quantity?: string; notes?: string | null } = {};
        if (formatQuantity(item.quantity) !== formatQuantity(q))
          changes.quantity = q;
        const nextNotes = notes.trim() || null;
        if (nextNotes !== (item.notes ?? null)) changes.notes = nextNotes;
        if (Object.keys(changes).length === 0) {
          onClose();
          return;
        }
        run(() => updatePantryFood(pantryId, item.foodId, changes), {
          success: `Updated ${shortName(item.food)}`,
          onSuccess: onClose,
          onError: (failure) =>
            setErrors(failure.fieldErrors ?? { quantity: failure.error }),
        });
      }}
    >
      <DialogHeader>
        <DialogTitle>Edit {shortName(item.food)}</DialogTitle>
        <DialogDescription>
          Change how much you have, or leave a note for the household.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <FormField
          id="edit-quantity"
          label="Quantity"
          hint="Decimals are fine, like 2.5."
          error={errors.quantity}
        >
          <Input
            inputMode="decimal"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            autoFocus
            required
          />
        </FormField>
        <FormField
          id="edit-notes"
          label="Notes"
          optional
          hint={`${notes.trim().length}/${MAX_NOTE_LENGTH} characters. Leave blank to remove the note.`}
          error={errors.notes}
        >
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={MAX_NOTE_LENGTH}
            placeholder="e.g. Top shelf, opened Monday"
          />
        </FormField>
      </div>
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
