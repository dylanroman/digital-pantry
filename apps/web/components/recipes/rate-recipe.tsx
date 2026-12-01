"use client";

import { Button } from "@repo/ui/button";
import { cn } from "@repo/ui/lib/utils";
import { Star } from "lucide-react";
import { useOptimistic, useState } from "react";

import { useAction } from "@/hooks/use-action";
import { rateRecipe, removeRecipeRating } from "@/lib/actions/recipes";

const NAMES = ["Bad", "Poor", "OK", "Good", "Great"];

/** Your own rating: 1 to 5 stars, which you can change or take back. */
export function RateRecipe({
  recipeId,
  stars,
}: {
  recipeId: string;
  stars: number | null;
}) {
  const [mine, setMine] = useOptimistic(stars);
  const [hovered, setHovered] = useState<number | null>(null);
  const { run } = useAction();
  const shown = hovered ?? mine ?? 0;

  return (
    <fieldset className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <legend className="mb-1 text-sm font-medium">Your rating</legend>
      <div className="inline-flex" onPointerLeave={() => setHovered(null)}>
        {NAMES.map((name, index) => {
          const value = index + 1;
          return (
            <label
              key={name}
              className="cursor-pointer rounded-sm p-1 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50"
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse") setHovered(value);
              }}
            >
              <input
                type="radio"
                name={`rating-${recipeId}`}
                className="sr-only"
                aria-label={`${value} ${value === 1 ? "star" : "stars"}: ${name}`}
                checked={mine === value}
                onChange={() =>
                  run(() => {
                    setMine(value);
                    return rateRecipe(recipeId, value);
                  })
                }
              />
              <Star
                aria-hidden="true"
                className={cn(
                  "size-7",
                  value <= shown
                    ? "fill-chart-amber text-chart-amber"
                    : "fill-none text-muted-foreground",
                )}
              />
            </label>
          );
        })}
      </div>
      {mine === null ? null : (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() =>
            run(() => {
              setMine(null);
              return removeRecipeRating(recipeId);
            })
          }
        >
          Clear
        </Button>
      )}
    </fieldset>
  );
}
