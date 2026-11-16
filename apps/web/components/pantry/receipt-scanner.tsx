"use client";

import { Alert } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import { Card } from "@repo/ui/card";
import { Textarea } from "@repo/ui/textarea";
import {
  ArrowLeft,
  CircleAlert,
  ImageUp,
  Loader2,
  ReceiptText,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { PageHeader } from "@/components/page-header";
import { useAction } from "@/hooks/use-action";
import {
  addPantryFoodsBulk,
  type BulkItemInput,
  matchReceiptLines,
} from "@/lib/actions/pantries";
import type { Pantry } from "@/lib/api/types";
import { parseReceiptText } from "@/lib/receipt/parse";

import {
  candidateKey,
  chosenFood,
  isAddQuantity,
  type MatchRow,
  ReviewRow,
} from "./match-review";

type ReceiptScannerProps = {
  pantry: Pantry;
  /** Current quantity per foodId, to show what an item adds to. */
  stock: Record<string, string>;
};

type Phase = "start" | "reading" | "matching" | "review";

export function ReceiptScanner({ pantry, stock }: ReceiptScannerProps) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("start");
  const [progress, setProgress] = useState(0);
  const [preview, setPreview] = useState<string>();
  const [text, setText] = useState("");
  const [rows, setRows] = useState<MatchRow[]>([]);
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
            id: item.id,
            text: item.text,
            code: item.code,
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

  function updateRow(id: string, change: Partial<MatchRow>) {
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, ...change } : row)),
    );
  }

  const chosen = rows.filter((row) => row.include && row.choice);
  const invalid = chosen.find((row) => !isAddQuantity(row.quantity));

  function addAll() {
    if (invalid) {
      setError(`Check the quantity for "${invalid.text}".`);
      return;
    }
    const items = chosen.flatMap((row): BulkItemInput[] => {
      const food = chosenFood(row);
      return food
        ? [{ ...food, quantity: row.quantity.trim(), receiptLine: row.text }]
        : [];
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
  rows: MatchRow[];
  stock: Record<string, string>;
  onChange: (id: string, change: Partial<MatchRow>) => void;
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
            key={row.id}
            row={row}
            stock={current}
            onChange={(change) => onChange(row.id, change)}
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
