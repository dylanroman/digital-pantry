"use client";

import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/input";
import { NativeSelect } from "@repo/ui/native-select";
import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";

import type { Pantry } from "@/lib/api/types";
import { HAVE_ALL, recipesHref } from "@/lib/recipes";

/** Which pantry to cook from, a title search, and only what needs no shopping. */
export function RecipeFilters({
  pantries,
  pantry,
  query,
  haveAll,
}: {
  pantries: Pantry[];
  /** A pantry's id, or "none". */
  pantry: string;
  query: string;
  haveAll: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Ticked at once, not when the recipes arrive.
  const [ticked, setTicked] = useOptimistic(haveAll);

  return (
    <form
      action="/recipes"
      className="mb-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap"
      aria-busy={pending}
    >
      {pantries.length > 0 ? (
        <NativeSelect
          name="pantry"
          aria-label="Pantry"
          value={pantry}
          className="sm:w-56"
          onChange={(event) => {
            const href = recipesHref({
              pantry: event.target.value,
              q: query,
              haveAll: ticked && event.target.value !== "none",
            });
            startTransition(() => router.push(href));
          }}
        >
          {pantries.map((p) => (
            <option key={p.pantryId} value={p.pantryId}>
              {p.pantryName}
            </option>
          ))}
          <option value="none">No pantry</option>
        </NativeSelect>
      ) : null}
      <div className="flex flex-1 gap-2">
        <Input
          key={query}
          type="search"
          name="q"
          aria-label="Search recipes"
          placeholder="Search recipe names"
          defaultValue={query}
          maxLength={100}
        />
        <Button type="submit" variant="outline" className="shrink-0">
          <Search aria-hidden="true" />
          Search
        </Button>
      </div>
      {pantry === "none" ? null : (
        <label className="flex w-fit cursor-pointer items-center gap-2.5 py-1 text-sm sm:basis-full">
          <input
            type="checkbox"
            name="have"
            value={HAVE_ALL}
            checked={ticked}
            className="size-5 shrink-0 accent-[var(--color-primary)]"
            onChange={(event) => {
              const next = event.target.checked;
              startTransition(() => {
                setTicked(next);
                router.push(recipesHref({ pantry, q: query, haveAll: next }));
              });
            }}
          />
          Hide recipes I&apos;d need to buy ingredients for
        </label>
      )}
    </form>
  );
}
