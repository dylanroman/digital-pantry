"use client";

import { Alert } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import { Skeleton } from "@repo/ui/skeleton";
import { CircleAlert, Loader2, Plus } from "lucide-react";
import { useEffect, useState } from "react";

import { useAction } from "@/hooks/use-action";
import type { FieldErrors } from "@/lib/action-result";
import { createFood, updateFood } from "@/lib/actions/foods";
import { getFoodDetail } from "@/lib/actions/pantries";

import {
  EMPTY_FOOD,
  FoodFields,
  foodToFormValues,
  formValuesToInput,
  type FoodFormValues,
  type FoodLookups,
} from "./food-fields";

export function FoodEditorButton({ lookups }: { lookups: FoodLookups }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus aria-hidden="true" />
        New food
      </Button>
      <FoodEditorDialog
        open={open}
        foodId={null}
        lookups={lookups}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

/** Create a custom food (foodId null) or edit one you created. */
export function FoodEditorDialog({
  open,
  foodId,
  lookups,
  onClose,
}: {
  open: boolean;
  foodId: string | null;
  lookups: FoodLookups;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? null : onClose())}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{foodId ? "Edit food" : "New food"}</DialogTitle>
          <DialogDescription>
            Custom foods are private to you, except in pantries you share.
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <EditorBody
            key={foodId ?? "new"}
            foodId={foodId}
            lookups={lookups}
            onClose={onClose}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function EditorBody({
  foodId,
  lookups,
  onClose,
}: {
  foodId: string | null;
  lookups: FoodLookups;
  onClose: () => void;
}) {
  const [values, setValues] = useState<FoodFormValues | null>(
    foodId ? null : EMPTY_FOOD,
  );
  const [loadError, setLoadError] = useState<string>();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string>();
  const { pending, run } = useAction();

  useEffect(() => {
    if (!foodId) return;
    let cancelled = false;
    getFoodDetail(foodId).then((result) => {
      if (cancelled) return;
      if (result.ok) setValues(foodToFormValues(result.data));
      else setLoadError(result.error);
    });
    return () => {
      cancelled = true;
    };
  }, [foodId]);

  if (loadError) {
    return (
      <Alert variant="error">
        <CircleAlert aria-hidden="true" />
        <p>{loadError}</p>
      </Alert>
    );
  }
  if (!values) {
    return (
      <div className="space-y-3" aria-busy="true">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setFormError(undefined);
        const input = formValuesToInput(values);
        run(() => (foodId ? updateFood(foodId, input) : createFood(input)), {
          success: (food) =>
            foodId ? `Saved ${food.foodName}` : `Created ${food.foodName}`,
          onSuccess: onClose,
          onError: (failure) => {
            setErrors(failure.fieldErrors ?? {});
            setFormError(failure.error);
          },
        });
      }}
    >
      {formError ? (
        <Alert variant="error" className="mb-4">
          <CircleAlert aria-hidden="true" />
          <p>{formError}</p>
        </Alert>
      ) : null}
      <FoodFields
        idPrefix="food-editor"
        values={values}
        onChange={setValues}
        lookups={lookups}
        errors={errors}
      />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending || !values.foodName.trim()}>
          {pending ? (
            <Loader2 className="animate-spin" aria-hidden="true" />
          ) : null}
          {foodId ? "Save changes" : "Create food"}
        </Button>
      </DialogFooter>
    </form>
  );
}
