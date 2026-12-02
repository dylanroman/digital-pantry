"use client";

import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/input";
import { NativeSelect } from "@repo/ui/native-select";
import { Loader2, Search } from "lucide-react";
import { useState, useTransition } from "react";

import { isGenericUsda } from "@/components/foods/food-meta";
import { matchReceiptLines } from "@/lib/actions/pantries";
import type { ReceiptCandidate } from "@/lib/api/types";
import {
  addQuantity,
  compareQuantity,
  formatQuantity,
  isValidQuantity,
} from "@/lib/decimal";
import { simplifyName } from "@/lib/food-name";

/**
 * A line (from a receipt, or said aloud) to review before adding: the food
 * it matched, a quantity, and a search for a different food.
 */

/** A food a line might be; "pantry" marks one already in this pantry. */
export type MatchCandidate = Omit<ReceiptCandidate, "reason"> & {
  reason: ReceiptCandidate["reason"] | "pantry";
};

export interface MatchRow {
  id: string;
  /** The line as read or heard. */
  text: string;
  /** A UPC printed on a receipt line. */
  code?: string;
  include: boolean;
  quantity: string;
  candidates: MatchCandidate[];
  /** candidateKey() of the chosen food, or "" to skip. */
  choice: string;
  /** The text used to search (abbreviations expanded). */
  expanded: string;
  /**
   * candidateKey() of a suggestion that's missing some of the words, so it
   * isn't ticked until the person checks it.
   */
  unsure?: string;
}

/**
 * Whether a food's name and brand contain every word of `text` (singular
 * or plural): "chili oil" isn't fully "Corn Oil".
 */
export function hasAllWords(text: string, c: MatchCandidate): boolean {
  const name = `${c.foodName} ${c.brandName ?? ""}`.toLowerCase();
  const words = text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [];
  return words
    .filter((word) => !IGNORED.has(word))
    .every(
      (word) =>
        name.includes(word) ||
        (word.length > 3 &&
          word.endsWith("s") &&
          name.includes(word.slice(0, -1))) ||
        (word.length > 4 &&
          word.endsWith("es") &&
          name.includes(word.slice(0, -2))),
    );
}

const IGNORED = new Set(["and", "the", "with", "some", "our", "for"]);

export const candidateKey = (c: MatchCandidate) =>
  c.foodId ? `food:${c.foodId}` : `fdc:${c.fdcId}`;

const REASON_LABEL: Record<MatchCandidate["reason"], string> = {
  pantry: "in pantry",
  remembered: "matched before",
  barcode: "barcode",
  catalog: "in catalog",
  search: "USDA",
};

function candidateLabel(c: MatchCandidate): string {
  const brand = c.brandName ? ` · ${c.brandName}` : "";
  const reason =
    c.reason === "search" && isGenericUsda(c.usdaDataType)
      ? "USDA generic"
      : REASON_LABEL[c.reason];
  const { name, attributes } = simplifyName({
    foodName: c.foodName,
    dataType: c.usdaDataType,
    brandName: c.brandName,
  });
  return `${[name, ...attributes].join(", ")}${brand} (${reason})`;
}

/** What to send to the bulk add for a row, or null if nothing is chosen. */
export function chosenFood(
  row: MatchRow,
): { foodId: string } | { fdcId: number } | null {
  const candidate = row.candidates.find((c) => candidateKey(c) === row.choice);
  if (!candidate) return null;
  if (candidate.foodId) return { foodId: candidate.foodId };
  if (candidate.fdcId !== null) return { fdcId: candidate.fdcId };
  return null;
}

/** A positive quantity with up to 3 decimals. */
export function isAddQuantity(value: string): boolean {
  const trimmed = value.trim();
  return isValidQuantity(trimmed) && compareQuantity(trimmed, "0") > 0;
}

export function ReviewRow({
  row,
  stock,
  onChange,
  disabled,
  variant = "receipt",
}: {
  row: MatchRow;
  stock: Record<string, string>;
  /** Receipt lines show as printed; voice shows what was heard. */
  variant?: "receipt" | "voice";
  onChange: (change: Partial<MatchRow>) => void;
  disabled: boolean;
}) {
  const [searchOpen, setSearchOpen] = useState(row.candidates.length === 0);
  const [query, setQuery] = useState(row.expanded || row.text);
  const [searching, startSearch] = useTransition();
  const [searchError, setSearchError] = useState<string>();
  const label = variant === "voice" ? `“${row.text}”` : row.text;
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
            {variant === "voice" ? (
              <p className="text-sm text-muted-foreground break-words">
                Heard {label}
              </p>
            ) : (
              <p className="font-mono text-sm break-all">{label}</p>
            )}
            {row.code ? (
              <Badge title="UPC printed on the receipt">UPC {row.code}</Badge>
            ) : null}
          </div>
          {row.unsure && row.choice === row.unsure ? (
            <p className="text-sm text-warning-soft-foreground">
              The closest match we found. Tick it if it&apos;s right, or search
              for a different food.
            </p>
          ) : null}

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
