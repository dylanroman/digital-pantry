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
import { Label } from "@repo/ui/label";
import { NativeSelect } from "@repo/ui/native-select";
import { Tabs, TabsList, TabsTrigger } from "@repo/ui/tabs";
import { Textarea } from "@repo/ui/textarea";
import { toast } from "@repo/ui/toaster";
import { CircleAlert, Loader2, Mic, Search, Square } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";

import { isGenericUsda } from "@/components/foods/food-meta";
import { isRedirect, useAction } from "@/hooks/use-action";
import {
  addPantryFoodsBulk,
  type BulkItemInput,
  consumePantryFood,
  matchReceiptLines,
  removePantryFood,
} from "@/lib/actions/pantries";
import type { PantryFood, ReceiptLineMatch } from "@/lib/api/types";
import {
  compareQuantity,
  formatQuantity,
  fromThousandths,
  isValidQuantity,
  toThousandths,
} from "@/lib/decimal";
import {
  amountToAdd,
  matchItems,
  parseVoiceCommand,
  readSpokenItems,
  resolveAmount,
  type SpokenItem,
  spokenIntent,
  type VoiceItem,
  type VoiceLine,
} from "@/lib/voice/parse";
import { isSpeechSupported, listen } from "@/lib/voice/speech";

import {
  candidateKey,
  chosenFood,
  isAddQuantity,
  type MatchCandidate,
  type MatchRow,
  ReviewRow,
} from "./match-review";

type Mode = "add" | "remove";

type VoiceDialogProps = {
  pantryId: string;
  pantryName: string;
  foods: PantryFood[];
};

const EXAMPLES: Record<Mode, string> = {
  add: "e.g. a dozen eggs, 2 cans of black beans and some bananas",
  remove: "e.g. 2 eggs, half the milk and the bananas",
};

/**
 * Say (or type) what you bought or used up, check the matches, then update
 * the pantry in one go. Nothing changes until the list is confirmed.
 */
export function VoiceDialog(props: VoiceDialogProps) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Mic aria-hidden="true" />
          Voice
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Update by voice</DialogTitle>
          <DialogDescription>
            Say what you bought or what you used up. You&apos;ll check the list
            before {props.pantryName} changes.
          </DialogDescription>
        </DialogHeader>
        {open ? <VoiceBody {...props} onDone={() => setOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function VoiceBody({
  pantryId,
  pantryName,
  foods,
  onDone,
}: VoiceDialogProps & { onDone: () => void }) {
  const [mode, setMode] = useState<Mode>("add");
  const [speech] = useState(isSpeechSupported);
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [speechError, setSpeechError] = useState<string>();
  /** The text being reviewed; `id` changes on every "Find items". */
  const [query, setQuery] = useState<{ text: string; id: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const textRef = useRef(text);
  const heardRef = useRef(false);
  const stopRef = useRef<(() => void) | null>(null);

  // Release the microphone when the dialog closes.
  useEffect(() => () => stopRef.current?.(), []);

  function updateText(value: string) {
    textRef.current = value;
    setText(value);
  }

  function find() {
    const value = textRef.current.trim();
    if (value)
      setQuery((current) => ({ text: value, id: (current?.id ?? 0) + 1 }));
  }

  function toggleListening() {
    if (listening) {
      stopRef.current?.();
      return;
    }
    setSpeechError(undefined);
    // Each tap adds to what's already there.
    const before = textRef.current.trim();
    const join = (heard: string) =>
      before && heard ? `${before}, ${heard}` : before || heard;
    heardRef.current = false;
    setListening(true);
    const session = listen({
      onText(heard) {
        if (heard) heardRef.current = true;
        updateText(join(heard));
      },
      onError: setSpeechError,
      onEnd() {
        setListening(false);
        stopRef.current = null;
        if (heardRef.current) find();
      },
    });
    stopRef.current = session.stop;
  }

  // "I bought …" on the Remove tab (or "I used …" on Add): offer to switch.
  const intent = useMemo(
    () => (query ? spokenIntent(readSpokenItems(query.text)) : null),
    [query],
  );

  return (
    <div className="space-y-4">
      <Tabs value={mode} onValueChange={(value) => setMode(value as Mode)}>
        <TabsList aria-label="What to do">
          <TabsTrigger value="add" disabled={busy}>
            Add
          </TabsTrigger>
          <TabsTrigger value="remove" disabled={busy}>
            Remove
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          find();
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="voice-text">
            {mode === "add"
              ? "What did you buy?"
              : "What did you use or throw out?"}
          </Label>
          {listening ? (
            <span
              className="inline-flex items-center gap-1.5 text-sm text-primary"
              role="status"
            >
              <span
                className="size-2 animate-pulse rounded-full bg-destructive"
                aria-hidden="true"
              />
              Listening…
            </span>
          ) : null}
        </div>
        <Textarea
          id="voice-text"
          value={text}
          rows={3}
          maxLength={1000}
          placeholder={EXAMPLES[mode]}
          onChange={(event) => updateText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              find();
            }
          }}
        />
        <div className="flex flex-wrap gap-2">
          {speech ? (
            <Button
              type="button"
              variant={listening ? "destructive" : "default"}
              onClick={toggleListening}
              disabled={busy}
              aria-pressed={listening}
            >
              {listening ? (
                <Square aria-hidden="true" />
              ) : (
                <Mic aria-hidden="true" />
              )}
              {listening ? "Stop listening" : "Speak"}
            </Button>
          ) : null}
          <Button
            type="submit"
            variant="outline"
            disabled={busy || listening || !text.trim()}
          >
            <Search aria-hidden="true" />
            Find items
          </Button>
        </div>
        {speech ? null : (
          <p className="text-sm text-muted-foreground">
            Voice input isn&apos;t available in this browser
            {typeof window !== "undefined" && !window.isSecureContext
              ? " over HTTP"
              : ""}
            . Type it, or use your keyboard&apos;s microphone.
          </p>
        )}
      </form>

      {speechError ? (
        <Alert variant="error">
          <CircleAlert aria-hidden="true" />
          <p>{speechError}</p>
        </Alert>
      ) : null}

      {intent && intent !== mode && !busy ? (
        <Alert>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-2">
            That sounds like {intent === "add" ? "adding" : "removing"} items.
            <Button size="sm" variant="outline" onClick={() => setMode(intent)}>
              Switch to {intent === "add" ? "Add" : "Remove"}
            </Button>
          </p>
        </Alert>
      ) : null}

      {query === null ? null : mode === "add" ? (
        <AddReview
          key={`add-${query.id}`}
          text={query.text}
          pantryId={pantryId}
          pantryName={pantryName}
          foods={foods}
          onBusy={setBusy}
          onDone={onDone}
        />
      ) : (
        <RemoveReview
          key={`remove-${query.id}`}
          text={query.text}
          pantryId={pantryId}
          pantryName={pantryName}
          foods={foods}
          onBusy={setBusy}
          onDone={onDone}
        />
      )}
    </div>
  );
}

type ReviewProps = VoiceDialogProps & {
  text: string;
  onBusy: (busy: boolean) => void;
  onDone: () => void;
};

const toVoiceItems = (foods: PantryFood[]): VoiceItem[] =>
  foods.map((item) => ({
    foodId: item.foodId,
    name: item.food.foodName,
    brand: item.food.brand?.brandName,
    quantity: item.quantity,
  }));

function NothingFound({ example }: { example: string }) {
  return (
    <p className="rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground">
      No items found in that. Try something like “{example}”.
    </p>
  );
}

// -------------------------------------------------------------------- add

interface AddRow extends MatchRow {
  /** The words sent to the matcher, remembered with the chosen food. */
  phrase: string;
}

function asCandidate(item: PantryFood): MatchCandidate {
  const { food } = item;
  return {
    foodId: food.foodId,
    fdcId: food.fdcId,
    sourceType: food.sourceType,
    usdaDataType: food.usdaDataType,
    foodName: food.foodName,
    brandName: food.brand?.brandName ?? null,
    categoryName: food.category?.categoryName ?? null,
    servingSize: food.servingSize,
    servingSizeUnit: food.servingSizeUnit?.unitName ?? null,
    reason: "pantry",
  };
}

const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ");

/**
 * "mac" and "cheese" were split on "and": keep them together when the joined
 * words' best match is a food named "… mac… and cheese …" that's in the
 * catalog or a generic USDA food (not just any branded product).
 */
function joinsName(left: string, right: string, match?: ReceiptLineMatch) {
  const top = match?.candidates[0];
  if (!top) return false;
  if (top.reason === "search" && !isGenericUsda(top.usdaDataType)) return false;
  const last = left.split(" ").at(-1);
  const first = right.split(" ")[0];
  if (!last || !first) return false;
  const escape = (word: string) => word.replace(/[^a-z0-9]/g, "");
  return new RegExp(`\\b${escape(last)}[a-z]* and ${escape(first)}`).test(
    plain(top.foodName),
  );
}

function AddReview({
  text,
  pantryId,
  pantryName,
  foods,
  onBusy,
  onDone,
}: ReviewProps) {
  const [rows, setRows] = useState<AddRow[] | null>(null);
  const [error, setError] = useState<string>();
  const { pending, run } = useAction();

  const stock = useMemo(
    () => Object.fromEntries(foods.map((item) => [item.foodId, item.quantity])),
    [foods],
  );

  useEffect(() => onBusy(pending), [pending, onBusy]);

  // Match once per text (the component is keyed by the query).
  const matched = useRef(false);
  useEffect(() => {
    if (matched.current) return;
    matched.current = true;
    const items = readSpokenItems(text);
    if (items.length === 0) {
      setRows([]);
      return;
    }
    void matchSpoken(items, foods).then(
      (result) =>
        typeof result === "string" ? setError(result) : setRows(result),
      (failure: unknown) => {
        if (isRedirect(failure)) throw failure;
        setError("Couldn't match those items. Please try again.");
      },
    );
  }, [text, foods]);

  function updateRow(id: string, change: Partial<MatchRow>) {
    setRows((current) =>
      current
        ? current.map((row) => (row.id === id ? { ...row, ...change } : row))
        : current,
    );
  }

  const chosen = (rows ?? []).filter((row) => row.include && row.choice);
  const invalid = chosen.some((row) => !isAddQuantity(row.quantity));

  function add() {
    const items = chosen.flatMap((row): BulkItemInput[] => {
      const food = chosenFood(row);
      return food
        ? [{ ...food, quantity: row.quantity.trim(), receiptLine: row.phrase }]
        : [];
    });
    setError(undefined);
    run(() => addPantryFoodsBulk(pantryId, items), {
      success: `Added ${items.length} ${items.length === 1 ? "item" : "items"} to ${pantryName}`,
      onSuccess: onDone,
      onError: (failure) => setError(failure.error),
    });
  }

  if (error && rows === null) {
    return (
      <Alert variant="error">
        <CircleAlert aria-hidden="true" />
        <p>{error}</p>
      </Alert>
    );
  }
  if (rows === null) {
    return (
      <p
        className="flex items-center gap-2 text-sm text-muted-foreground"
        role="status"
      >
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        Finding foods…
      </p>
    );
  }
  if (rows.length === 0)
    return <NothingFound example="a dozen eggs and milk" />;

  return (
    <div className="space-y-3">
      <ul aria-label="Items to add" className="space-y-3">
        {rows.map((row) => (
          <ReviewRow
            key={row.id}
            row={row}
            stock={stock}
            variant="voice"
            disabled={pending}
            onChange={(change) => updateRow(row.id, change)}
          />
        ))}
      </ul>
      {error ? (
        <Alert variant="error">
          <CircleAlert aria-hidden="true" />
          <p>{error}</p>
        </Alert>
      ) : null}
      <div className="flex justify-end">
        <Button
          onClick={add}
          disabled={pending || chosen.length === 0 || invalid}
        >
          {pending ? (
            <Loader2 className="animate-spin" aria-hidden="true" />
          ) : null}
          Add {chosen.length} {chosen.length === 1 ? "item" : "items"}
        </Button>
      </div>
    </div>
  );
}

/** Finds foods for spoken items; a string is an error to show. */
async function matchSpoken(
  items: SpokenItem[],
  foods: PantryFood[],
): Promise<AddRow[] | string> {
  // Also try each "x and y" whole, in case it's one food's name.
  const joins = items.flatMap((item, index) => {
    const previous = items[index - 1];
    return previous && item.afterAnd && !item.explicit
      ? [{ index, phrase: `${previous.phrase} and ${item.phrase}` }]
      : [];
  });
  const phrases = [
    ...items.map((item) => item.phrase),
    ...joins.map((j) => j.phrase),
  ];
  if (phrases.length > 80) return "That's a lot at once. Try fewer items.";
  const result = await matchReceiptLines(
    phrases.map((phrase) => ({ text: phrase })),
  );
  if (!result.ok) return result.error;
  const matches = result.data;

  // Join the pairs whose whole name matched.
  type Entry = {
    heard: string;
    phrase: string;
    item: SpokenItem;
    match?: ReceiptLineMatch;
  };
  const entries: Entry[] = [];
  items.forEach((item, index) => {
    const join = joins.find((j) => j.index === index);
    const previous = entries[entries.length - 1];
    if (
      join &&
      previous &&
      joinsName(
        previous.phrase,
        item.phrase,
        matches[items.length + joins.indexOf(join)],
      )
    ) {
      entries[entries.length - 1] = {
        heard: `${previous.heard} and ${item.heard}`,
        phrase: join.phrase,
        item: previous.item,
        match: matches[items.length + joins.indexOf(join)],
      };
      return;
    }
    entries.push({
      heard: item.heard,
      phrase: item.phrase,
      item,
      match: matches[index],
    });
  });

  const inPantry = new Map(foods.map((food) => [food.foodId, food]));
  const voiceItems = toVoiceItems(foods);
  return entries.map((entry, index): AddRow => {
    // Something already in this pantry goes first, so it's topped up.
    const local = matchItems(entry.phrase, voiceItems).find(
      (m) => m.score >= 0.75,
    );
    const pantryFood = local ? inPantry.get(local.foodId) : undefined;
    const server: MatchCandidate[] = (entry.match?.candidates ?? [])
      .filter((c) => !pantryFood || c.foodId !== pantryFood.foodId)
      .map((c) =>
        c.foodId && inPantry.has(c.foodId) ? { ...c, reason: "pantry" } : c,
      );
    const candidates = pantryFood
      ? [asCandidate(pantryFood), ...server]
      : server;
    const first = candidates[0];
    return {
      id: `add-${index}`,
      text: entry.heard,
      phrase: entry.phrase,
      expanded: entry.match?.expanded ?? entry.phrase,
      include: first !== undefined,
      quantity: amountToAdd(entry.item.amount),
      candidates,
      choice: first ? candidateKey(first) : "",
    };
  });
}

// ----------------------------------------------------------------- remove

interface RemoveRow {
  line: VoiceLine;
  /** "" when no item is chosen. */
  foodId: string;
  include: boolean;
  all: boolean;
  amount: string;
  /** The amount was typed, so keep it when the item changes. */
  edited: boolean;
  error?: string;
}

function RemoveReview({
  text,
  pantryId,
  pantryName,
  foods,
  onBusy,
  onDone,
}: ReviewProps) {
  const byId = useMemo(
    () => new Map(foods.map((item) => [item.foodId, item])),
    [foods],
  );
  const byName = useMemo(
    () =>
      [...foods].sort((a, b) =>
        a.food.foodName.localeCompare(b.food.foodName, undefined, {
          sensitivity: "base",
        }),
      ),
    [foods],
  );
  const [rows, setRows] = useState<RemoveRow[]>(() =>
    parseVoiceCommand(text, toVoiceItems(foods)).map((line) => {
      const item = line.foodId ? byId.get(line.foodId) : undefined;
      const { all, value } = item
        ? resolveAmount(line.amount, item.quantity)
        : {
            all: line.amount.kind === "all",
            value: line.amount.kind === "count" ? line.amount.value : "1",
          };
      return {
        line,
        foodId: item?.foodId ?? "",
        include: Boolean(item),
        all,
        amount: value,
        edited: false,
      };
    }),
  );
  const [applying, startApply] = useTransition();

  useEffect(() => onBusy(applying), [applying, onBusy]);

  function updateRow(index: number, change: Partial<RemoveRow>) {
    setRows((current) =>
      current.map((row, i) =>
        i === index ? { ...row, ...change, error: undefined } : row,
      ),
    );
  }

  function chooseItem(index: number, foodId: string) {
    const row = rows[index];
    if (!row) return;
    const item = byId.get(foodId);
    const change: Partial<RemoveRow> = { foodId, include: Boolean(item) };
    if (item && !row.edited) {
      const { all, value } = resolveAmount(row.line.amount, item.quantity);
      change.all = all;
      change.amount = value;
    }
    updateRow(index, change);
  }

  /** Why a row can't be applied, if it can't. */
  function problem(row: RemoveRow, index: number): string | undefined {
    const item = byId.get(row.foodId);
    if (!item) return undefined;
    if (
      rows.some(
        (other, i) => i < index && other.include && other.foodId === row.foodId,
      )
    ) {
      return `${item.food.foodName} is already in the list above.`;
    }
    if (row.all) return undefined;
    const amount = row.amount.trim();
    if (!isValidQuantity(amount) || compareQuantity(amount, "0") <= 0) {
      return "Enter an amount, like 1 or 0.5.";
    }
    return undefined;
  }

  const chosen = rows.filter((row) => row.include && byId.has(row.foodId));
  const invalid = rows.some(
    (row, index) => row.include && problem(row, index) !== undefined,
  );

  function apply() {
    startApply(async () => {
      const done: string[] = [];
      const remaining: RemoveRow[] = [];
      for (const row of rows) {
        const item = byId.get(row.foodId);
        if (!row.include || !item) {
          remaining.push(row);
          continue;
        }
        const name = item.food.foodName;
        const amount = row.amount.trim();
        const removeAll =
          row.all || compareQuantity(amount, item.quantity) >= 0;
        try {
          const result = removeAll
            ? await removePantryFood(pantryId, item.foodId)
            : await consumePantryFood(pantryId, item.foodId, amount);
          if (result.ok) {
            done.push(
              removeAll
                ? `removed ${name}`
                : `used ${formatQuantity(amount)} ${name}`,
            );
          } else {
            remaining.push({ ...row, error: result.error });
          }
        } catch (error) {
          if (isRedirect(error)) throw error;
          remaining.push({
            ...row,
            error: "Something went wrong. Please try again.",
          });
        }
      }

      if (done.length) {
        const summary = done.join(", ");
        toast.success(
          `Updated ${pantryName}: ${summary.charAt(0).toUpperCase()}${summary.slice(1)}.`,
        );
      }
      if (remaining.some((row) => row.error)) {
        setRows(remaining);
      } else {
        onDone();
      }
    });
  }

  if (foods.length === 0) {
    return (
      <p className="rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground">
        {pantryName} is empty, so there&apos;s nothing to remove yet.
      </p>
    );
  }
  if (rows.length === 0) return <NothingFound example="2 eggs and the milk" />;

  return (
    <div className="space-y-3">
      <ul aria-label="Items to update" className="space-y-3">
        {rows.map((row, index) => (
          <RemoveRowItem
            key={row.line.id}
            row={row}
            item={byId.get(row.foodId)}
            foods={byName}
            problem={row.include ? problem(row, index) : undefined}
            disabled={applying}
            onChange={(change) => updateRow(index, change)}
            onChooseItem={(foodId) => chooseItem(index, foodId)}
          />
        ))}
      </ul>
      <div className="flex justify-end">
        <Button
          onClick={apply}
          disabled={applying || chosen.length === 0 || invalid}
        >
          {applying ? (
            <Loader2 className="animate-spin" aria-hidden="true" />
          ) : null}
          Update {chosen.length} {chosen.length === 1 ? "item" : "items"}
        </Button>
      </div>
    </div>
  );
}

function RemoveRowItem({
  row,
  item,
  foods,
  problem,
  disabled,
  onChange,
  onChooseItem,
}: {
  row: RemoveRow;
  item: PantryFood | undefined;
  foods: PantryFood[];
  problem: string | undefined;
  disabled: boolean;
  onChange: (change: Partial<RemoveRow>) => void;
  onChooseItem: (foodId: string) => void;
}) {
  const heard = `“${row.line.heard}”`;
  const matches = new Set(row.line.candidates);
  const label = (food: PantryFood) =>
    `${food.food.foodName} (${formatQuantity(food.quantity)} in pantry)`;
  const amount = row.amount.trim();
  const after =
    item && !row.all && isValidQuantity(amount)
      ? toThousandths(item.quantity) - toThousandths(amount)
      : null;

  return (
    <li
      className={`rounded-lg border bg-card p-4 ${row.include && item ? "border-border" : "border-dashed border-border opacity-80"}`}
    >
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 size-4 accent-[var(--color-primary)]"
          checked={row.include && Boolean(item)}
          disabled={disabled || !item}
          onChange={(event) => onChange({ include: event.target.checked })}
          aria-label={`Include ${heard}`}
        />
        <div className="min-w-0 flex-1 space-y-3">
          <p className="text-sm break-words text-muted-foreground">
            Heard {heard}
          </p>
          <div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-2 sm:grid-cols-[minmax(0,1fr)_6rem] sm:gap-3">
            <NativeSelect
              aria-label={`Item for ${heard}`}
              value={row.foodId}
              disabled={disabled}
              onChange={(event) => onChooseItem(event.target.value)}
            >
              <option value="">
                {matches.size
                  ? "Skip this"
                  : "Not in this pantry: choose an item"}
              </option>
              {matches.size ? (
                <optgroup label="Best matches">
                  {row.line.candidates.flatMap((foodId) => {
                    const food = foods.find((f) => f.foodId === foodId);
                    return food
                      ? [
                          <option key={foodId} value={foodId}>
                            {label(food)}
                          </option>,
                        ]
                      : [];
                  })}
                </optgroup>
              ) : null}
              <optgroup label={matches.size ? "Other items" : "Items"}>
                {foods
                  .filter((food) => !matches.has(food.foodId))
                  .map((food) => (
                    <option key={food.foodId} value={food.foodId}>
                      {label(food)}
                    </option>
                  ))}
              </optgroup>
            </NativeSelect>
            <Input
              aria-label={`Amount for ${heard}`}
              inputMode="decimal"
              value={
                row.all
                  ? item
                    ? formatQuantity(item.quantity)
                    : ""
                  : row.amount
              }
              disabled={disabled || row.all || !item}
              aria-invalid={(problem !== undefined && !row.all) || undefined}
              onChange={(event) =>
                onChange({ amount: event.target.value, edited: true })
              }
            />
          </div>
          {item ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  className="size-3.5 accent-[var(--color-primary)]"
                  checked={row.all}
                  disabled={disabled}
                  onChange={(event) =>
                    onChange({
                      all: event.target.checked,
                      amount: event.target.checked
                        ? row.amount
                        : compareQuantity(item.quantity, "1") > 0
                          ? "1"
                          : formatQuantity(item.quantity),
                      edited: true,
                    })
                  }
                />
                All of it
              </label>
              <span>
                {row.all || (after !== null && after <= 0n)
                  ? `Removes ${item.food.foodName} from the pantry`
                  : after !== null
                    ? `In pantry: ${formatQuantity(item.quantity)} → ${formatQuantity(fromThousandths(after))}`
                    : null}
              </span>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Nothing in this pantry matches. Choose an item, or leave it out.
            </p>
          )}
          {problem ? (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          ) : null}
          {row.error ? (
            <p role="alert" className="text-sm text-destructive">
              {row.error}
            </p>
          ) : null}
        </div>
      </div>
    </li>
  );
}
