"use client";

import { Alert } from "@repo/ui/alert";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Card } from "@repo/ui/card";
import { Input } from "@repo/ui/input";
import { NativeSelect } from "@repo/ui/native-select";
import { Textarea } from "@repo/ui/textarea";
import {
  ArrowLeft,
  CircleAlert,
  ImageUp,
  Loader2,
  ReceiptText,
  RotateCcw,
  Search,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { isGenericUsda } from "@/components/foods/food-meta";
import { PageHeader } from "@/components/page-header";
import { useAction } from "@/hooks/use-action";
import {
  addPantryFoodsBulk,
  type BulkItemInput,
  matchReceiptLines,
} from "@/lib/actions/pantries";
import type { Pantry, ReceiptCandidate } from "@/lib/api/types";
import {
  addQuantity,
  compareQuantity,
  formatQuantity,
  isValidQuantity,
} from "@/lib/decimal";
import { parseReceiptText, type ReceiptItem } from "@/lib/receipt/parse";

type ReceiptScannerProps = {
  pantry: Pantry;
  /** Current quantity per foodId, to show what an item adds to. */
  stock: Record<string, string>;
};

type Phase = "start" | "reading" | "matching" | "review";

interface Row {
  item: ReceiptItem;
  include: boolean;
  quantity: string;
  candidates: ReceiptCandidate[];
  /** candidateKey() of the chosen food, or "" to skip. */
  choice: string;
  expanded: string;
}

const candidateKey = (c: ReceiptCandidate) =>
  c.foodId ? `food:${c.foodId}` : `fdc:${c.fdcId}`;

const REASON_LABEL: Record<ReceiptCandidate["reason"], string> = {
  remembered: "matched before",
  barcode: "barcode",
  catalog: "in catalog",
  search: "USDA",
};

function candidateLabel(c: ReceiptCandidate): string {
  const brand = c.brandName ? ` · ${c.brandName}` : "";
  const reason =
    c.reason === "search" && isGenericUsda(c.usdaDataType)
      ? "USDA generic"
      : REASON_LABEL[c.reason];
  return `${c.foodName}${brand} (${reason})`;
}

export function ReceiptScanner({ pantry, stock }: ReceiptScannerProps) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("start");
  const [progress, setProgress] = useState(0);
  const [preview, setPreview] = useState<string>();
  const [text, setText] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string>();
  const [, startMatching] = useTransition();
  const { pending, run } = useAction();
  const pantryHref = `/pantries/${pantry.pantryId}`;

  function reset() {
    if (preview) URL.revokeObjectURL(preview);
    setPreview(undefined);
    setText("");
    setRows([]);
    setError(undefined);
    setProgress(0);
    setPhase("start");
  }

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Choose a photo (JPEG, PNG or HEIC).");
      return;
    }
    if (preview) URL.revokeObjectURL(preview);
    setPreview(URL.createObjectURL(file));
    setError(undefined);
    setProgress(0);
    setPhase("reading");
    try {
      // Loaded on demand: Tesseract.js is large and only needed here.
      const { readReceiptText } = await import("@/lib/receipt/ocr");
      const recognized = await readReceiptText(file, setProgress);
      setText(recognized);
      match(recognized);
    } catch {
      setPhase("start");
      setError(
        "Couldn't read that photo. Try again in good light, or type the items instead.",
      );
    }
  }

  function match(receiptText: string) {
    const items = parseReceiptText(receiptText);
    if (items.length === 0) {
      setRows([]);
      setPhase("review");
      return;
    }
    setPhase("matching");
    setError(undefined);
    startMatching(async () => {
      const result = await matchReceiptLines(
        items.map((item) => ({ text: item.text, code: item.code })),
      );
      if (!result.ok) {
        setError(result.error);
        setPhase("start");
        return;
      }
      setRows(
        items.map((item, index) => {
          const line = result.data[index];
          const candidates = line?.candidates ?? [];
          const first = candidates[0];
          return {
            item,
            include: first !== undefined,
            quantity: String(item.quantity),
            candidates,
            choice: first ? candidateKey(first) : "",
            expanded: line?.expanded ?? "",
          };
        }),
      );
      setPhase("review");
    });
  }

  function updateRow(id: string, change: Partial<Row>) {
    setRows((current) =>
      current.map((row) => (row.item.id === id ? { ...row, ...change } : row)),
    );
  }

  const chosen = rows.filter((row) => row.include && row.choice);
  const invalid = chosen.find(
    (row) =>
      !isValidQuantity(row.quantity.trim()) ||
      compareQuantity(row.quantity.trim(), "0") <= 0,
  );

  function addAll() {
    if (invalid) {
      setError(`Check the quantity for "${invalid.item.text}".`);
      return;
    }
    const items = chosen.flatMap((row): BulkItemInput[] => {
      const candidate = row.candidates.find(
        (c) => candidateKey(c) === row.choice,
      );
      if (!candidate) return [];
      const base = {
        quantity: row.quantity.trim(),
        receiptLine: row.item.text,
      };
      if (candidate.foodId) return [{ ...base, foodId: candidate.foodId }];
      if (candidate.fdcId !== null)
        return [{ ...base, fdcId: candidate.fdcId }];
      return [];
    });
    setError(undefined);
    run(() => addPantryFoodsBulk(pantry.pantryId, items), {
      success: (added) =>
        `Added ${items.length} ${items.length === 1 ? "item" : "items"} to ${pantry.pantryName}` +
        (added.length < items.length ? " (repeats were combined)" : ""),
      onSuccess: () => {
        router.push(pantryHref);
        router.refresh();
      },
      onError: (failure) => setError(failure.error),
    });
  }

  return (
    <>
      <PageHeader
        eyebrow={
          <Link
            href={pantryHref}
            className="inline-flex items-center gap-1.5 rounded-sm hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            {pantry.pantryName}
          </Link>
        }
        title="Scan a receipt"
        description="Add everything from a grocery receipt at once."
      />

      <div className="mx-auto max-w-3xl space-y-6">
        {error ? (
          <Alert variant="error">
            <CircleAlert aria-hidden="true" />
            <p>{error}</p>
          </Alert>
        ) : null}

        {phase === "start" ? (
          <StartCard
            onPhoto={(file) => void onPhoto(file)}
            text={text}
            onTextChange={setText}
            onUseText={() => match(text)}
          />
        ) : null}

        {phase === "reading" || phase === "matching" ? (
          <Card className="space-y-4 p-6">
            <div className="flex items-center gap-4">
              {preview ? (
                // eslint-disable-next-line @next/next/no-img-element -- local blob preview
                <img
                  src={preview}
                  alt="Your receipt"
                  className="h-24 w-16 rounded-md border border-border object-cover"
                />
              ) : null}
              <div className="flex-1 space-y-2">
                <p className="flex items-center gap-2 font-medium">
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  {phase === "reading"
                    ? "Reading the receipt on this device…"
                    : "Matching items to foods…"}
                </p>
                {phase === "reading" ? (
                  <div
                    role="progressbar"
                    aria-label="Reading the receipt"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(progress * 100)}
                    className="h-2 overflow-hidden rounded-full bg-muted"
                  >
                    <div
                      className="h-full rounded-full bg-primary transition-[width]"
                      style={{ width: `${Math.round(progress * 100)}%` }}
                    />
                  </div>
                ) : null}
              </div>
            </div>
          </Card>
        ) : null}

        {phase === "review" ? (
          <>
            {rows.length === 0 ? (
              <Card className="space-y-2 p-6">
                <h2 className="font-semibold">No items found</h2>
                <p className="text-sm text-muted-foreground">
                  Item lines end with a price, like “GV WHL MLK 3.48”. Fix the
                  text below and try again, or retake the photo flat and in good
                  light.
                </p>
              </Card>
            ) : (
              <ReviewList
                rows={rows}
                stock={stock}
                onChange={updateRow}
                disabled={pending}
              />
            )}

            <details className="rounded-lg border border-border bg-card p-4 text-sm">
              <summary className="cursor-pointer font-medium">
                Receipt text ({text.split("\n").filter(Boolean).length} lines)
              </summary>
              <div className="mt-3 space-y-3">
                <Textarea
                  aria-label="Receipt text"
                  className="min-h-48 font-mono text-xs"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                />
                <Button variant="outline" size="sm" onClick={() => match(text)}>
                  Match again
                </Button>
              </div>
            </details>

            <div className="sticky bottom-4 flex flex-col-reverse gap-2 rounded-lg border border-border bg-card/95 p-3 shadow-card backdrop-blur sm:flex-row sm:items-center sm:justify-between">
              <Button variant="ghost" onClick={reset} disabled={pending}>
                <RotateCcw aria-hidden="true" />
                Start over
              </Button>
              <Button
                onClick={addAll}
                disabled={pending || chosen.length === 0}
              >
                {pending ? (
                  <Loader2 className="animate-spin" aria-hidden="true" />
                ) : null}
                {chosen.length === 0
                  ? "Choose items to add"
                  : `Add ${chosen.length} ${chosen.length === 1 ? "item" : "items"} to ${pantry.pantryName}`}
              </Button>
            </div>
          </>
        ) : null}
      </div>
    </>
  );
}

function ReviewList({
  rows: list,
  stock: current,
  onChange,
  disabled,
}: {
  rows: Row[];
  stock: Record<string, string>;
  onChange: (id: string, change: Partial<Row>) => void;
  disabled: boolean;
}) {
  const matched = list.filter((row) => row.candidates.length > 0).length;
  return (
    <section aria-labelledby="receipt-items" className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="receipt-items" className="text-lg font-semibold">
          {list.length} {list.length === 1 ? "item" : "items"} found
        </h2>
        <p className="text-sm text-muted-foreground">
          {matched} matched · check before adding
        </p>
      </div>
      <ul aria-label="Receipt items" className="space-y-3">
        {list.map((row) => (
          <ReviewRow
            key={row.item.id}
            row={row}
            stock={current}
            onChange={(change) => onChange(row.item.id, change)}
            disabled={disabled}
          />
        ))}
      </ul>
    </section>
  );
}

function StartCard({
  onPhoto,
  text,
  onTextChange,
  onUseText,
}: {
  onPhoto: (file: File | undefined) => void;
  text: string;
  onTextChange: (text: string) => void;
  onUseText: () => void;
}) {
  return (
    <Card className="space-y-5 p-6">
      <div className="flex items-start gap-3">
        <ReceiptText
          className="mt-0.5 size-6 shrink-0 text-primary"
          aria-hidden="true"
        />
        <div className="space-y-1">
          <h2 className="font-semibold">Take a photo of your receipt</h2>
          <p className="text-sm text-muted-foreground">
            Lay it flat in good light and fit the item lines in the frame. Long
            receipts work best in two photos.
          </p>
        </div>
      </div>
      <Button size="lg" asChild>
        <label className="w-full cursor-pointer sm:w-auto">
          <ImageUp aria-hidden="true" />
          Take or choose a photo
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={(event) => {
              onPhoto(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </label>
      </Button>
      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        The photo is read on this device and never uploaded. Only the item lines
        are sent to find matching foods.
      </p>
      <details className="rounded-md border border-border p-3 text-sm">
        <summary className="cursor-pointer font-medium">
          Type or paste receipt lines instead
        </summary>
        <div className="mt-3 space-y-3">
          <Textarea
            aria-label="Receipt lines"
            className="min-h-40 font-mono text-xs"
            placeholder={
              "GV WHL MLK GAL   3.48\nKRO 2% RF MLK    2.99\n2 x eggs 4.50"
            }
            value={text}
            onChange={(event) => onTextChange(event.target.value)}
          />
          <Button
            variant="secondary"
            onClick={onUseText}
            disabled={!text.trim()}
          >
            Find matches
          </Button>
        </div>
      </details>
    </Card>
  );
}

function ReviewRow({
  row,
  stock,
  onChange,
  disabled,
}: {
  row: Row;
  stock: Record<string, string>;
  onChange: (change: Partial<Row>) => void;
  disabled: boolean;
}) {
  const [searchOpen, setSearchOpen] = useState(row.candidates.length === 0);
  const [query, setQuery] = useState(row.expanded || row.item.text);
  const [searching, startSearch] = useTransition();
  const [searchError, setSearchError] = useState<string>();
  const label = row.item.text;
  const selected = row.candidates.find((c) => candidateKey(c) === row.choice);
  const have = selected?.foodId ? stock[selected.foodId] : undefined;
  const quantityValid =
    isValidQuantity(row.quantity.trim()) &&
    compareQuantity(row.quantity.trim(), "0") > 0;

  function search(event: React.FormEvent) {
    event.preventDefault();
    const term = query.trim();
    if (term.length < 2) return;
    setSearchError(undefined);
    startSearch(async () => {
      const result = await matchReceiptLines([{ text: term }]);
      if (!result.ok) {
        setSearchError(result.error);
        return;
      }
      const found = result.data[0]?.candidates ?? [];
      if (found.length === 0) {
        setSearchError(`Nothing matches “${term}”.`);
        return;
      }
      const keys = new Set(found.map(candidateKey));
      const first = found[0];
      onChange({
        candidates: [
          ...found,
          ...row.candidates.filter((c) => !keys.has(candidateKey(c))),
        ],
        choice: first ? candidateKey(first) : row.choice,
        include: true,
      });
      setSearchOpen(false);
    });
  }

  return (
    <li
      className={`rounded-lg border bg-card p-4 transition-opacity ${row.include && row.choice ? "border-border" : "border-dashed border-border opacity-80"}`}
    >
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 size-4 accent-[var(--color-primary)]"
          checked={row.include && row.choice !== ""}
          disabled={disabled || row.choice === ""}
          onChange={(event) => onChange({ include: event.target.checked })}
          aria-label={`Add ${label}`}
        />
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-mono text-sm break-all">{label}</p>
            {row.item.code ? (
              <Badge title="UPC printed on the receipt">
                UPC {row.item.code}
              </Badge>
            ) : null}
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)_4.5rem] gap-2 sm:grid-cols-[minmax(0,1fr)_6rem] sm:gap-3">
            <NativeSelect
              aria-label={`Food for ${label}`}
              value={row.choice}
              disabled={disabled}
              onChange={(event) =>
                onChange({
                  choice: event.target.value,
                  include: event.target.value !== "",
                })
              }
            >
              {row.candidates.map((c) => (
                <option key={candidateKey(c)} value={candidateKey(c)}>
                  {candidateLabel(c)}
                </option>
              ))}
              <option value="">
                {row.candidates.length ? "Skip this line" : "No match yet"}
              </option>
            </NativeSelect>
            <Input
              aria-label={`Quantity for ${label}`}
              inputMode="decimal"
              value={row.quantity}
              disabled={disabled}
              aria-invalid={!quantityValid || undefined}
              onChange={(event) => onChange({ quantity: event.target.value })}
            />
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {selected?.categoryName ? (
              <span>{selected.categoryName}</span>
            ) : null}
            {selected?.servingSize && selected.servingSizeUnit ? (
              <span>
                Serving {formatQuantity(selected.servingSize)}{" "}
                {selected.servingSizeUnit}
              </span>
            ) : null}
            {have && quantityValid ? (
              <span>
                In pantry: {formatQuantity(have)} →{" "}
                {formatQuantity(addQuantity(have, row.quantity.trim()))}
              </span>
            ) : null}
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              onClick={() => setSearchOpen((open) => !open)}
              aria-expanded={searchOpen}
            >
              <Search className="size-3.5" aria-hidden="true" />
              {searchOpen ? "Hide search" : "Search for a different food"}
            </button>
          </div>

          {searchOpen ? (
            <form onSubmit={search} className="flex gap-2" role="search">
              <Input
                type="search"
                aria-label={`Search foods for ${label}`}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                maxLength={200}
              />
              <Button
                type="submit"
                variant="outline"
                size="sm"
                className="h-10"
                disabled={searching || query.trim().length < 2}
              >
                {searching ? (
                  <Loader2 className="animate-spin" aria-hidden="true" />
                ) : null}
                Search
              </Button>
            </form>
          ) : null}
          {searchError ? (
            <p role="alert" className="text-sm text-destructive">
              {searchError}
            </p>
          ) : null}
        </div>
      </div>
    </li>
  );
}
