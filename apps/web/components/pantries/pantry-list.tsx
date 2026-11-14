"use client";

import { Badge } from "@repo/ui/badge";
import { Input } from "@repo/ui/input";
import { Boxes, Crown, Search, ShoppingBasket, Users } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { EmptyState } from "@/components/empty-state";
import type { Pantry } from "@/lib/api/types";

import { CreatePantryButton } from "./create-pantry-dialog";

export function PantryList({ pantries }: { pantries: Pantry[] }) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q
      ? pantries.filter((p) => p.pantryName.toLowerCase().includes(q))
      : pantries;
  }, [pantries, query]);

  if (pantries.length === 0) {
    return (
      <EmptyState
        icon={<Boxes aria-hidden="true" />}
        title="No pantries yet"
        description="Create your first pantry, or accept an invite to someone else's."
        action={<CreatePantryButton label="Create a pantry" />}
      />
    );
  }

  return (
    <section aria-label="Pantries" className="space-y-4">
      {pantries.length > 3 ? (
        <div className="relative max-w-sm">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Search pantries"
            placeholder="Search pantries"
            className="pl-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      ) : null}

      {filtered.length === 0 ? (
        <p className="py-10 text-center text-muted-foreground">
          No pantries match “{query}”.
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((pantry) => (
            <li key={pantry.pantryId}>
              <Link
                href={`/pantries/${pantry.pantryId}`}
                className="group flex h-full flex-col gap-4 rounded-lg border border-border bg-card p-5 shadow-card transition-colors outline-none hover:border-ring/50 focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-display text-xl font-semibold break-words group-hover:text-primary">
                    {pantry.pantryName}
                  </h2>
                  {pantry.role === "OWNER" ? (
                    <Badge variant="success">
                      <Crown aria-hidden="true" />
                      Owner
                    </Badge>
                  ) : (
                    <Badge>Member</Badge>
                  )}
                </div>
                <dl className="mt-auto flex gap-5 text-sm text-muted-foreground">
                  <div className="flex items-center gap-1.5">
                    <ShoppingBasket className="size-4" aria-hidden="true" />
                    <dt className="sr-only">Foods</dt>
                    <dd>
                      {pantry.foodCount}{" "}
                      {pantry.foodCount === 1 ? "food" : "foods"}
                    </dd>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Users className="size-4" aria-hidden="true" />
                    <dt className="sr-only">Members</dt>
                    <dd>
                      {pantry.memberCount}{" "}
                      {pantry.memberCount === 1 ? "member" : "members"}
                    </dd>
                  </div>
                </dl>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
