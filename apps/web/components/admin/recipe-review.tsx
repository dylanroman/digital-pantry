"use client";

import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Check, ExternalLink, Trash2 } from "lucide-react";

import { useAction } from "@/hooks/use-action";
import {
  adminApproveRecipe,
  adminRemoveRecipe,
} from "@/lib/actions/admin-recipes";
import type { AdminRecipe } from "@/lib/api/types";

const REASONS: Record<string, string> = {
  SAFETY: "unsafe",
  WRONG: "wrong or missing",
  COPYRIGHT: "copied",
  OTHER: "something else",
};

/** A recipe, why it was held or reported, and what to do with it. */
export function RecipeReview({ recipe }: { recipe: AdminRecipe }) {
  const { pending, run } = useAction();
  return (
    <li className="rounded-lg border border-border bg-card p-4 shadow-card">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2 font-medium break-words">
            {recipe.title}
            {recipe.reviewed ? <Badge variant="success">Approved</Badge> : null}
            {recipe.ratingAverage === null ? null : (
              <Badge>
                {recipe.ratingAverage.toFixed(1)} stars ({recipe.ratingCount})
              </Badge>
            )}
          </h2>
          <a
            href={recipe.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-flex items-center gap-1 text-sm text-muted-foreground underline underline-offset-4"
          >
            Wikibooks page
            <ExternalLink className="size-3.5" aria-hidden="true" />
          </a>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={
              pending || (recipe.reviewed && recipe.status === "PUBLISHED")
            }
            aria-label={`Approve ${recipe.title}`}
            onClick={() =>
              run(() => adminApproveRecipe(recipe.recipeId), {
                success: `Approved ${recipe.title}`,
              })
            }
          >
            <Check aria-hidden="true" />
            Approve
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="text-destructive hover:bg-destructive-soft hover:text-destructive"
            disabled={pending || recipe.status === "REMOVED"}
            aria-label={`Remove ${recipe.title}`}
            onClick={() =>
              run(() => adminRemoveRecipe(recipe.recipeId), {
                success: `Removed ${recipe.title}`,
              })
            }
          >
            <Trash2 aria-hidden="true" />
            Remove
          </Button>
        </div>
      </div>
      {recipe.issues.length > 0 || recipe.reports.length > 0 ? (
        <ul className="mt-3 space-y-1 text-sm">
          {recipe.reports.map((report, index) => (
            <li key={`r${index}`} className="text-destructive">
              Reported on{" "}
              {new Date(report.reportedAt).toLocaleDateString("en-US", {
                dateStyle: "medium",
                timeZone: "UTC",
              })}
              : {REASONS[report.reason] ?? report.reason}
            </li>
          ))}
          {recipe.issues.map((issue, index) => (
            <li key={`i${index}`} className="break-words text-muted-foreground">
              {issue.code}: {issue.detail}
            </li>
          ))}
        </ul>
      ) : null}
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-medium">Recipe</summary>
        <ul className="mt-2 space-y-1">
          {recipe.lines.map((line, index) => (
            <li
              key={index}
              className={
                line.kind.endsWith("HEADING")
                  ? "pt-2 font-semibold"
                  : "break-words"
              }
            >
              {line.kind === "STEP"
                ? "→ "
                : line.kind === "WARNING"
                  ? "⚠ "
                  : line.kind.endsWith("HEADING")
                    ? ""
                    : "• "}
              {line.text}
            </li>
          ))}
        </ul>
      </details>
    </li>
  );
}
