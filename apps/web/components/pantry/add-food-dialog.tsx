"use client";

import { Alert } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@repo/ui/dialog";
import { Input } from "@repo/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@repo/ui/tabs";
import { CircleAlert, ExternalLink, Loader2, Plus, Search } from "lucide-react";
import { useEffect, useState, useTransition } from "react";

import { FormField } from "@/components/form-field";
import { useAction } from "@/hooks/use-action";
import type { FieldErrors } from "@/lib/action-result";
import { createFoodInPantry } from "@/lib/actions/foods";
import { addPantryFood, searchFoods } from "@/lib/actions/pantries";
import type { FoodSummary } from "@/lib/api/types";
import { isValidQuantity } from "@/lib/decimal";

import {
  EMPTY_FOOD,
  FoodFields,
  formValuesToInput,
  type FoodFormValues,
  type FoodLookups,
} from "../foods/food-fields";
import { describeServing, SourceBadge } from "../foods/food-meta";

type AddFoodDialogProps = {
  pantryId: string;
  existingFoodIds: Set<string>;
  lookups: FoodLookups;
};

export function AddFoodDialog({
  pantryId,
  existingFoodIds,
  lookups,
}: AddFoodDialogProps) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState("search");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus aria-hidden="true" />
          Add food
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Add food</DialogTitle>
          <DialogDescription>
            Pick a food from the catalog, add one from the USDA database, or
            create your own.
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList>
              <TabsTrigger value="search">Search</TabsTrigger>
              <TabsTrigger value="usda">USDA ID</TabsTrigger>
              <TabsTrigger value="custom">Custom</TabsTrigger>
            </TabsList>
            <TabsContent value="search">
              <SearchTab
                pantryId={pantryId}
                existingFoodIds={existingFoodIds}
                onDone={() => setOpen(false)}
              />
            </TabsContent>
            <TabsContent value="usda">
              <UsdaTab pantryId={pantryId} onDone={() => setOpen(false)} />
            </TabsContent>
            <TabsContent value="custom">
              <CustomTab
                pantryId={pantryId}
                lookups={lookups}
                onDone={() => setOpen(false)}
              />
            </TabsContent>
          </Tabs>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function QuantityInput({
  id,
  value,
  onChange,
  error,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  return (
    <FormField
      id={id}
      label="Quantity"
      hint="How many you have. Decimals are fine."
      error={error}
    >
      <Input
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required
      />
    </FormField>
  );
}

function quantityError(quantity: string) {
  return isValidQuantity(quantity)
    ? undefined
    : "Use a number ≥ 0 with up to 3 decimal places.";
}

// ------------------------------------------------------------------ search

function SearchTab({
  pantryId,
  existingFoodIds,
  onDone,
}: {
  pantryId: string;
  existingFoodIds: Set<string>;
  onDone: () => void;
}) {
  const [query, setQuery] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [results, setResults] = useState<FoodSummary[] | null>(null);
  const [searchError, setSearchError] = useState<string>();
  const [quantityErr, setQuantityErr] = useState<string>();
  const [searching, startSearch] = useTransition();
  const [addingId, setAddingId] = useState<string>();
  const { pending, run } = useAction();

  // Debounced search (also runs once on open with an empty query).
  useEffect(() => {
    const handle = setTimeout(() => {
      startSearch(async () => {
        const result = await searchFoods(query);
        if (result.ok) {
          setResults(result.data);
          setSearchError(undefined);
        } else {
          setSearchError(result.error);
        }
      });
    }, 250);
    return () => clearTimeout(handle);
  }, [query]);

  function add(food: FoodSummary) {
    const err = quantityError(quantity.trim());
    setQuantityErr(err);
    if (err) return;
    setAddingId(food.foodId);
    run(
      () =>
        addPantryFood(pantryId, {
          foodId: food.foodId,
          quantity: quantity.trim(),
        }),
      {
        success: `Added ${food.foodName}`,
        onSuccess: onDone,
      },
    );
  }

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="search"
          aria-label="Search foods"
          placeholder="Search by name, e.g. oats"
          className="pl-9"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
      </div>
      <QuantityInput
        id="search-quantity"
        value={quantity}
        onChange={setQuantity}
        error={quantityErr}
      />

      {searchError ? (
        <Alert variant="error">
          <CircleAlert aria-hidden="true" />
          <p>{searchError}</p>
        </Alert>
      ) : null}

      <div aria-live="polite" aria-busy={searching}>
        {results === null ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Searching…
          </p>
        ) : results.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No foods match “{query}”. Try the USDA ID or Custom tab.
          </p>
        ) : (
          <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-md border border-border">
            {results.map((food) => {
              const inPantry = existingFoodIds.has(food.foodId);
              const serving = describeServing(food);
              return (
                <li
                  key={food.foodId}
                  className="flex items-center justify-between gap-3 p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{food.foodName}</p>
                    <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <SourceBadge food={food} />
                      {food.brand ? <span>{food.brand.brandName}</span> : null}
                      {serving ? <span>· {serving}</span> : null}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant={inPantry ? "outline" : "default"}
                    disabled={inPantry || pending}
                    onClick={() => add(food)}
                    aria-label={
                      inPantry
                        ? `${food.foodName} is already in this pantry`
                        : `Add ${food.foodName}`
                    }
                  >
                    {pending && addingId === food.foodId ? (
                      <Loader2 className="animate-spin" aria-hidden="true" />
                    ) : null}
                    {inPantry ? "In pantry" : "Add"}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

// -------------------------------------------------------------------- usda

function UsdaTab({
  pantryId,
  onDone,
}: {
  pantryId: string;
  onDone: () => void;
}) {
  const [fdcId, setFdcId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string>();
  const { pending, run } = useAction();

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const id = Number(fdcId.trim());
        const next: FieldErrors = {};
        if (!/^\d+$/.test(fdcId.trim()) || id < 1 || id > 2_147_483_647) {
          next.fdcId = "Enter a FoodData Central ID (a whole number).";
        }
        const qErr = quantityError(quantity.trim());
        if (qErr) next.quantity = qErr;
        setErrors(next);
        setFormError(undefined);
        if (Object.keys(next).length > 0) return;

        run(
          () =>
            addPantryFood(pantryId, { fdcId: id, quantity: quantity.trim() }),
          {
            success: (row) => `Added ${row.food.foodName}`,
            onSuccess: onDone,
            onError: (failure) => {
              if (failure.code === "NOT_FOUND" && /USDA/.test(failure.error)) {
                setErrors({ fdcId: "USDA has no food with this ID." });
              } else {
                setErrors(failure.fieldErrors ?? {});
                setFormError(failure.error);
              }
            },
          },
        );
      }}
    >
      <p className="text-sm text-muted-foreground">
        We check our database first and import the food from USDA FoodData
        Central the first time anyone adds it, including its brand, serving
        size, and nutrition.
      </p>
      {formError ? (
        <Alert variant="error">
          <CircleAlert aria-hidden="true" />
          <p>{formError}</p>
        </Alert>
      ) : null}
      <FormField
        id="fdc-id"
        label="FoodData Central ID"
        error={errors.fdcId}
        hint="Branded foods only, e.g. 2517161."
      >
        <Input
          inputMode="numeric"
          value={fdcId}
          onChange={(e) => setFdcId(e.target.value)}
          required
        />
      </FormField>
      <QuantityInput
        id="usda-quantity"
        value={quantity}
        onChange={setQuantity}
        error={errors.quantity}
      />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
        <a
          href="https://fdc.nal.usda.gov/food-search?type=Branded"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-sm text-primary underline-offset-4 hover:underline"
        >
          Find an ID on FoodData Central
          <ExternalLink className="size-3.5" aria-hidden="true" />
        </a>
        <Button type="submit" disabled={pending}>
          {pending ? (
            <Loader2 className="animate-spin" aria-hidden="true" />
          ) : null}
          {pending ? "Looking up…" : "Add from USDA"}
        </Button>
      </div>
    </form>
  );
}

// ------------------------------------------------------------------ custom

function CustomTab({
  pantryId,
  lookups,
  onDone,
}: {
  pantryId: string;
  lookups: FoodLookups;
  onDone: () => void;
}) {
  const [values, setValues] = useState<FoodFormValues>(EMPTY_FOOD);
  const [quantity, setQuantity] = useState("1");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string>();
  const { pending, run } = useAction();

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const qErr = quantityError(quantity.trim());
        if (qErr) {
          setErrors({ quantity: qErr });
          return;
        }
        setFormError(undefined);
        run(
          () =>
            createFoodInPantry(
              pantryId,
              formValuesToInput(values),
              quantity.trim(),
            ),
          {
            success: (row) => `Created and added ${row.food.foodName}`,
            onSuccess: onDone,
            onError: (failure) => {
              setErrors(failure.fieldErrors ?? {});
              setFormError(failure.error);
            },
          },
        );
      }}
    >
      <p className="text-sm text-muted-foreground">
        Custom foods are yours: other people only see them in pantries you
        share.
      </p>
      {formError ? (
        <Alert variant="error">
          <CircleAlert aria-hidden="true" />
          <p>{formError}</p>
        </Alert>
      ) : null}
      <FoodFields
        idPrefix="custom"
        values={values}
        onChange={setValues}
        lookups={lookups}
        errors={errors}
      />
      <QuantityInput
        id="custom-quantity"
        value={quantity}
        onChange={setQuantity}
        error={errors.quantity}
      />
      <div className="flex justify-end">
        <Button type="submit" disabled={pending || !values.foodName.trim()}>
          {pending ? (
            <Loader2 className="animate-spin" aria-hidden="true" />
          ) : null}
          Create and add
        </Button>
      </div>
    </form>
  );
}
