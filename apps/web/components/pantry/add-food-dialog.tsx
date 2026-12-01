"use client";

import { Alert } from "@repo/ui/alert";
import { Badge } from "@repo/ui/badge";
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
import { Textarea } from "@repo/ui/textarea";
import {
  CircleAlert,
  Database,
  ExternalLink,
  Landmark,
  Loader2,
  Plus,
  Search,
  Tag,
} from "lucide-react";
import { useEffect, useState, useTransition } from "react";

import { FormField } from "@/components/form-field";
import { useAction } from "@/hooks/use-action";
import type { FieldErrors } from "@/lib/action-result";
import { createFoodInPantry } from "@/lib/actions/foods";
import {
  addPantryFood,
  lookupBarcode,
  searchFoods,
  searchUsda,
} from "@/lib/actions/pantries";
import type {
  FoodSummary,
  PaginationMeta,
  PantryFood,
  UsdaSearchResult,
} from "@/lib/api/types";
import { formatQuantity, isValidQuantity } from "@/lib/decimal";
import {
  nameWithAttributes,
  shortName,
  simpleFood,
  simplifyName,
  type SimpleName,
} from "@/lib/food-name";
import { MAX_NOTE_LENGTH } from "@/lib/limits";

import {
  EMPTY_FOOD,
  FoodFields,
  formValuesToInput,
  type FoodFormValues,
  type FoodLookups,
} from "../foods/food-fields";
import {
  CategoryBadge,
  describeServing,
  isGenericUsda,
  SourceBadge,
  USDA_DATASET_LABEL,
} from "../foods/food-meta";
import { BarcodeScanner } from "./barcode-scanner";
import { VoicePanel } from "./voice-panel";

type AddFoodDialogProps = {
  pantryId: string;
  pantryName: string;
  /** What's in the pantry now, for the voice tab's top-ups. */
  foods: PantryFood[];
  existingFoodIds: Set<string>;
  lookups: FoodLookups;
};

/** Quantity and notes apply to whichever food you add. */
interface ItemDetails {
  quantity: string;
  notes: string;
}

function checkItem(details: ItemDetails): FieldErrors {
  const errors: FieldErrors = {};
  if (!isValidQuantity(details.quantity.trim())) {
    errors.quantity = "Use a number ≥ 0 with up to 3 decimal places.";
  }
  if (details.notes.trim().length > MAX_NOTE_LENGTH) {
    errors.notes = `Keep notes to ${MAX_NOTE_LENGTH} characters.`;
  }
  return errors;
}

export function AddFoodDialog({
  pantryId,
  pantryName,
  foods,
  existingFoodIds,
  lookups,
}: AddFoodDialogProps) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState("usda");
  const [details, setDetails] = useState<ItemDetails>({
    quantity: "1",
    notes: "",
  });
  const [detailErrors, setDetailErrors] = useState<FieldErrors>({});

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setTab("usda");
      setDetails({ quantity: "1", notes: "" });
      setDetailErrors({});
    }
  }

  /** Validates quantity/notes; returns the cleaned values or null. */
  function readDetails(): { quantity: string; notes?: string } | null {
    const errors = checkItem(details);
    setDetailErrors(errors);
    if (Object.keys(errors).length > 0) return null;
    const notes = details.notes.trim();
    return { quantity: details.quantity.trim(), ...(notes ? { notes } : {}) };
  }

  const shared = {
    pantryId,
    readDetails,
    onDone: () => onOpenChange(false),
    onFieldErrors: setDetailErrors,
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button>
          <Plus aria-hidden="true" />
          Add food
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add food</DialogTitle>
          <DialogDescription>
            Search the USDA FoodData Central database, scan a barcode, pick
            something already in your catalog, create your own food, or say what
            you bought.
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <div className="space-y-5">
            {/* The voice tab sets a quantity per item instead. */}
            <div
              className="grid gap-4 sm:grid-cols-[8rem_1fr]"
              hidden={tab === "voice"}
            >
              <FormField
                id="add-quantity"
                label="Quantity"
                error={detailErrors.quantity}
              >
                <Input
                  inputMode="decimal"
                  value={details.quantity}
                  onChange={(e) =>
                    setDetails({ ...details, quantity: e.target.value })
                  }
                  required
                />
              </FormField>
              <FormField
                id="add-notes"
                label="Notes"
                optional
                error={detailErrors.notes}
              >
                <Textarea
                  className="min-h-10"
                  rows={1}
                  maxLength={MAX_NOTE_LENGTH}
                  placeholder="e.g. Top shelf, opened Monday"
                  value={details.notes}
                  onChange={(e) =>
                    setDetails({ ...details, notes: e.target.value })
                  }
                />
              </FormField>
            </div>
            <Tabs value={tab} onValueChange={setTab}>
              {/* Five tabs: scroll sideways on narrow phones. */}
              <TabsList className="overflow-x-auto [scrollbar-width:none] [&>*]:whitespace-nowrap">
                <TabsTrigger value="usda">USDA search</TabsTrigger>
                <TabsTrigger value="barcode">Barcode</TabsTrigger>
                <TabsTrigger value="catalog">My catalog</TabsTrigger>
                <TabsTrigger value="custom">Custom</TabsTrigger>
                <TabsTrigger value="voice">Voice</TabsTrigger>
              </TabsList>
              <TabsContent value="usda">
                <UsdaTab {...shared} existingFoodIds={existingFoodIds} />
              </TabsContent>
              <TabsContent value="barcode">
                <BarcodeTab {...shared} existingFoodIds={existingFoodIds} />
              </TabsContent>
              <TabsContent value="catalog">
                <CatalogTab {...shared} existingFoodIds={existingFoodIds} />
              </TabsContent>
              <TabsContent value="custom">
                <CustomTab {...shared} lookups={lookups} />
              </TabsContent>
              <TabsContent value="voice">
                <VoicePanel
                  mode="add"
                  pantryId={pantryId}
                  pantryName={pantryName}
                  foods={foods}
                  onDone={shared.onDone}
                />
              </TabsContent>
            </Tabs>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

type TabProps = {
  pantryId: string;
  readDetails: () => { quantity: string; notes?: string } | null;
  onDone: () => void;
  onFieldErrors: (errors: FieldErrors) => void;
};

/** The API's 409 wording is for developers; say it in UI terms. */
function addFailureMessage(failure: { code?: string; error: string }) {
  return failure.code === "CONFLICT"
    ? "This food is already in the pantry. Use Edit on its card to change the quantity or notes."
    : failure.error;
}

function ErrorAlert({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <Alert variant="error">
      <CircleAlert aria-hidden="true" />
      <p>{message}</p>
    </Alert>
  );
}

// -------------------------------------------------------------- USDA search

function UsdaTab({
  pantryId,
  readDetails,
  onDone,
  onFieldErrors,
  existingFoodIds,
}: TabProps & { existingFoodIds: Set<string> }) {
  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState<string | null>(null);
  const [results, setResults] = useState<UsdaSearchResult[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [searchError, setSearchError] = useState<string>();
  const [searching, startSearch] = useTransition();
  const [addingId, setAddingId] = useState<number>();
  const [addError, setAddError] = useState<string>();
  const { pending, run } = useAction();

  // Searches run on submit (not per keystroke) to spare the USDA rate limit.
  function search(page: number) {
    const term = page === 1 ? query.trim() : (submitted ?? "");
    if (term.length < 2) {
      setSearchError("Type at least 2 characters to search.");
      return;
    }
    setSearchError(undefined);
    startSearch(async () => {
      const result = await searchUsda(term, page);
      if (!result.ok) {
        setSearchError(result.error);
        return;
      }
      setSubmitted(term);
      setMeta(result.data.meta);
      setResults((prev) =>
        page === 1 ? result.data.items : [...prev, ...result.data.items],
      );
    });
  }

  function add(hit: UsdaSearchResult) {
    const details = readDetails();
    if (!details) return;
    setAddingId(hit.fdcId);
    setAddError(undefined);
    run(() => addPantryFood(pantryId, { fdcId: hit.fdcId, ...details }), {
      success: (row) => `Added ${shortName(row.food)}`,
      onSuccess: onDone,
      onError: (failure) => {
        if (failure.fieldErrors) onFieldErrors(failure.fieldErrors);
        setAddError(addFailureMessage(failure));
      },
    });
  }

  return (
    <div className="space-y-4">
      <form
        role="search"
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          search(1);
        }}
      >
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Search USDA foods"
            placeholder="Search USDA branded foods, e.g. cheerios"
            className="pl-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            maxLength={100}
            autoFocus
          />
        </div>
        <Button type="submit" variant="secondary" disabled={searching}>
          {searching ? (
            <Loader2 className="animate-spin" aria-hidden="true" />
          ) : null}
          Search
        </Button>
      </form>

      <ErrorAlert message={searchError ?? addError} />

      <div aria-live="polite" aria-busy={searching}>
        {submitted === null ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Search over 2 million branded foods from USDA FoodData Central.
            Foods are copied into your catalog the first time anyone adds them.
          </p>
        ) : results.length === 0 && !searching ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            USDA has no branded foods matching “{submitted}”.
          </p>
        ) : (
          <>
            <ul
              aria-label="USDA search results"
              className="max-h-80 divide-y divide-border overflow-y-auto rounded-md border border-border"
            >
              {results.map((hit) => (
                <UsdaHitItem
                  key={hit.fdcId}
                  hit={hit}
                  inPantry={
                    hit.foodId !== null && existingFoodIds.has(hit.foodId)
                  }
                  disabled={pending}
                  adding={pending && addingId === hit.fdcId}
                  onAdd={() => add(hit)}
                />
              ))}
            </ul>
            {meta && meta.page < meta.totalPages ? (
              <div className="mt-3 flex items-center justify-between gap-2 text-sm text-muted-foreground">
                <span>
                  Showing {results.length} of {meta.totalItems}
                  {meta.totalItems >= 200 ? "+" : ""}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={searching}
                  onClick={() => search(meta.page + 1)}
                >
                  Load more
                </Button>
              </div>
            ) : null}
          </>
        )}
      </div>

      <ByIdForm
        pantryId={pantryId}
        readDetails={readDetails}
        onDone={onDone}
        onFieldErrors={onFieldErrors}
      />
    </div>
  );
}

/** Fallback for people who already know a FoodData Central ID. */
function ByIdForm({ pantryId, readDetails, onDone, onFieldErrors }: TabProps) {
  const [fdcId, setFdcId] = useState("");
  const [error, setError] = useState<string>();
  const [alertMessage, setAlertMessage] = useState<string>();
  const { pending, run } = useAction();

  return (
    <details className="rounded-md border border-border px-3 py-2 text-sm">
      <summary className="cursor-pointer font-medium">
        Know the FoodData Central ID?
      </summary>
      {alertMessage ? (
        <div className="mt-3">
          <ErrorAlert message={alertMessage} />
        </div>
      ) : null}
      <form
        className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-start"
        onSubmit={(event) => {
          event.preventDefault();
          const id = Number(fdcId.trim());
          if (!/^\d+$/.test(fdcId.trim()) || id < 1 || id > 2_147_483_647) {
            setError("Enter a FoodData Central ID (a whole number).");
            return;
          }
          const details = readDetails();
          if (!details) return;
          setError(undefined);
          setAlertMessage(undefined);
          run(() => addPantryFood(pantryId, { fdcId: id, ...details }), {
            success: (row) => `Added ${shortName(row.food)}`,
            onSuccess: onDone,
            onError: (failure) => {
              if (failure.fieldErrors?.quantity || failure.fieldErrors?.notes)
                onFieldErrors(failure.fieldErrors);
              if (failure.code === "NOT_FOUND" && /USDA/.test(failure.error)) {
                setError("USDA has no food with this ID.");
              } else {
                setAlertMessage(addFailureMessage(failure));
              }
            },
          });
        }}
      >
        <div className="flex-1">
          <FormField id="fdc-id" label="FoodData Central ID" error={error}>
            <Input
              inputMode="numeric"
              value={fdcId}
              onChange={(e) => setFdcId(e.target.value)}
              placeholder="e.g. 2517161"
            />
          </FormField>
        </div>
        <Button
          type="submit"
          variant="outline"
          className="sm:mt-6"
          disabled={pending}
        >
          {pending ? (
            <Loader2 className="animate-spin" aria-hidden="true" />
          ) : null}
          Add by ID
        </Button>
      </form>
      <a
        href="https://fdc.nal.usda.gov/food-search?type=Branded"
        target="_blank"
        rel="noreferrer"
        className="mt-2 inline-flex items-center gap-1.5 text-primary underline-offset-4 hover:underline"
      >
        Browse FoodData Central
        <ExternalLink className="size-3.5" aria-hidden="true" />
      </a>
    </details>
  );
}

/** To choose between foods with the same short name. */
function Attributes({ of }: { of: SimpleName }) {
  if (of.attributes.length === 0) return null;
  return (
    <p className="text-xs break-words text-muted-foreground">
      {of.attributes.join(", ")}
    </p>
  );
}

/** One USDA product with its brand, serving, category and an Add button. */
function UsdaHitItem({
  hit,
  inPantry,
  disabled,
  adding,
  onAdd,
}: {
  hit: UsdaSearchResult;
  inPantry: boolean;
  disabled: boolean;
  adding: boolean;
  onAdd: () => void;
}) {
  const simple = simplifyName(hit);
  const label = nameWithAttributes(simple);
  const serving =
    hit.servingSize && hit.servingSizeUnit
      ? `${formatQuantity(hit.servingSize)} ${hit.servingSizeUnit}`
      : null;
  return (
    <li className="flex items-center justify-between gap-3 p-3">
      <div className="min-w-0 space-y-1">
        <p className="font-medium break-words">{simple.name}</p>
        <Attributes of={simple} />
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {hit.brandName ? <span>{hit.brandName}</span> : null}
          {serving ? <span>· {serving}</span> : null}
          <span>· FDC {hit.fdcId}</span>
        </p>
        <div className="flex flex-wrap gap-1.5">
          {isGenericUsda(hit.dataType) ? (
            <Badge
              variant="success"
              title={`USDA ${USDA_DATASET_LABEL[hit.dataType]}: a generic food, not a packaged product`}
            >
              <Landmark aria-hidden="true" />
              Generic
            </Badge>
          ) : null}
          {hit.categoryName ? (
            <Badge title="USDA FoodData Central category">
              <Tag aria-hidden="true" />
              {hit.categoryName}
            </Badge>
          ) : null}
          {hit.foodId ? (
            <Badge
              variant="success"
              title="Already in the database: adding it won't call USDA"
            >
              <Database aria-hidden="true" />
              In catalog
            </Badge>
          ) : null}
        </div>
      </div>
      <Button
        size="sm"
        variant={inPantry ? "outline" : "default"}
        disabled={inPantry || disabled}
        onClick={onAdd}
        aria-label={
          inPantry ? `${label} is already in this pantry` : `Add ${label}`
        }
      >
        {adding ? (
          <Loader2 className="animate-spin" aria-hidden="true" />
        ) : null}
        {inPantry ? "In pantry" : "Add"}
      </Button>
    </li>
  );
}

// ---------------------------------------------------------------- barcode

function BarcodeTab({
  pantryId,
  readDetails,
  onDone,
  onFieldErrors,
  existingFoodIds,
}: TabProps & { existingFoodIds: Set<string> }) {
  const [code, setCode] = useState<string | null>(null);
  const [results, setResults] = useState<UsdaSearchResult[]>([]);
  const [error, setError] = useState<string>();
  const [looking, startLookup] = useTransition();
  const [addingId, setAddingId] = useState<number>();
  const { pending, run } = useAction();

  function lookup(scanned: string) {
    setError(undefined);
    startLookup(async () => {
      const result = await lookupBarcode(scanned);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setCode(scanned);
      setResults(result.data);
    });
  }

  function add(hit: UsdaSearchResult) {
    const details = readDetails();
    if (!details) return;
    setAddingId(hit.fdcId);
    setError(undefined);
    run(() => addPantryFood(pantryId, { fdcId: hit.fdcId, ...details }), {
      success: (row) => `Added ${shortName(row.food)}`,
      onSuccess: onDone,
      onError: (failure) => {
        if (failure.fieldErrors) onFieldErrors(failure.fieldErrors);
        setError(addFailureMessage(failure));
      },
    });
  }

  return (
    <div className="space-y-4">
      <BarcodeScanner onCode={lookup} busy={looking || pending} />
      <ErrorAlert message={error} />
      <div aria-live="polite" aria-busy={looking}>
        {looking ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Looking up the barcode…
          </p>
        ) : code === null ? null : results.length === 0 ? (
          <p className="rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground">
            USDA has no branded food with barcode {code}. Try USDA search by
            name, or create a custom food.
          </p>
        ) : (
          <>
            <p className="mb-2 text-sm text-muted-foreground">Barcode {code}</p>
            <ul
              aria-label="Barcode results"
              className="divide-y divide-border rounded-md border border-border"
            >
              {results.map((hit) => (
                <UsdaHitItem
                  key={hit.fdcId}
                  hit={hit}
                  inPantry={
                    hit.foodId !== null && existingFoodIds.has(hit.foodId)
                  }
                  disabled={pending}
                  adding={pending && addingId === hit.fdcId}
                  onAdd={() => add(hit)}
                />
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------- my catalog

function CatalogTab({
  pantryId,
  readDetails,
  onDone,
  onFieldErrors,
  existingFoodIds,
}: TabProps & { existingFoodIds: Set<string> }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<FoodSummary[] | null>(null);
  const [searchError, setSearchError] = useState<string>();
  const [searching, startSearch] = useTransition();
  const [addingId, setAddingId] = useState<string>();
  const { pending, run } = useAction();

  // The local catalog is cheap to query, so this one searches as you type.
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
    const details = readDetails();
    if (!details) return;
    setAddingId(food.foodId);
    run(() => addPantryFood(pantryId, { foodId: food.foodId, ...details }), {
      success: `Added ${shortName(food)}`,
      onSuccess: onDone,
      onError: (failure) => {
        if (failure.fieldErrors) onFieldErrors(failure.fieldErrors);
        setSearchError(addFailureMessage(failure));
      },
    });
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
          aria-label="Search your catalog"
          placeholder="Foods already in Digital Pantry, e.g. oats"
          className="pl-9"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <ErrorAlert message={searchError} />
      <div aria-live="polite" aria-busy={searching}>
        {results === null ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Searching…
          </p>
        ) : results.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Nothing in your catalog matches “{query}”. Try USDA search.
          </p>
        ) : (
          <ul
            aria-label="Catalog results"
            className="max-h-80 divide-y divide-border overflow-y-auto rounded-md border border-border"
          >
            {results.map((food) => {
              const inPantry = existingFoodIds.has(food.foodId);
              const serving = describeServing(food);
              const simple = simpleFood(food);
              const label = nameWithAttributes(simple);
              return (
                <li
                  key={food.foodId}
                  className="flex items-center justify-between gap-3 p-3"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="font-medium break-words">{simple.name}</p>
                    <Attributes of={simple} />
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <SourceBadge food={food} />
                      <CategoryBadge food={food} />
                      {food.brand ? <span>{food.brand.brandName}</span> : null}
                      {serving ? <span>· {serving}</span> : null}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant={inPantry ? "outline" : "default"}
                    disabled={inPantry || pending}
                    onClick={() => add(food)}
                    aria-label={
                      inPantry
                        ? `${label} is already in this pantry`
                        : `Add ${label}`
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

// ------------------------------------------------------------------ custom

function CustomTab({
  pantryId,
  readDetails,
  onDone,
  onFieldErrors,
  lookups,
}: TabProps & { lookups: FoodLookups }) {
  const [values, setValues] = useState<FoodFormValues>(EMPTY_FOOD);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string>();
  const { pending, run } = useAction();

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const details = readDetails();
        if (!details) return;
        setFormError(undefined);
        run(
          () =>
            createFoodInPantry(
              pantryId,
              formValuesToInput(values),
              details.quantity,
              details.notes,
            ),
          {
            success: (row) => `Created and added ${shortName(row.food)}`,
            onSuccess: onDone,
            onError: (failure) => {
              setErrors(failure.fieldErrors ?? {});
              if (failure.fieldErrors?.quantity || failure.fieldErrors?.notes)
                onFieldErrors(failure.fieldErrors);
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
      <ErrorAlert message={formError} />
      <FoodFields
        idPrefix="custom"
        values={values}
        onChange={setValues}
        lookups={lookups}
        errors={errors}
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
