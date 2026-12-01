"use client";

import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/input";
import { NativeSelect } from "@repo/ui/native-select";
import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import type { Pantry } from "@/lib/api/types";
import { recipesHref } from "@/lib/recipes";

/** Which pantry to cook from, and a title search. */
export function RecipeFilters({
  pantries,
  pantry,
  query,
}: {
  pantries: Pantry[];
  /** A pantry's id, or "none". */
  pantry: string;
  query: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <form
      action="/recipes"
      className="mb-6 flex flex-col gap-3 sm:flex-row"
      aria-busy={pending}
    >
      {pantries.length > 0 ? (
        <NativeSelect
          name="pantry"
          aria-label="Pantry"
          value={pantry}
          className="sm:w-56"
          onChange={(event) => {
            const href = recipesHref({ pantry: event.target.value, q: query });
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
    </form>
  );
}
