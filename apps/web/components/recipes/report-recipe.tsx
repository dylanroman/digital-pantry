"use client";

import { Button } from "@repo/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@repo/ui/dialog";
import { Flag, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { useAction } from "@/hooks/use-action";
import { reportRecipe } from "@/lib/actions/recipes";
import type { RecipeReportReason } from "@/lib/api/types";

const REASONS: [RecipeReportReason, string][] = [
  ["SAFETY", "It could be unsafe to make or eat"],
  ["WRONG", "Something's wrong or missing"],
  ["COPYRIGHT", "It's copied from somewhere"],
  ["OTHER", "Something else"],
];

export function ReportRecipe({
  recipeId,
  reported,
  backHref,
}: {
  recipeId: string;
  reported: boolean;
  backHref: string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<RecipeReportReason | "">("");
  const { pending, run } = useAction();
  const router = useRouter();

  if (reported) {
    return (
      <p className="text-sm text-muted-foreground">
        You reported this recipe. Thanks.
      </p>
    );
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          <Flag aria-hidden="true" />
          Report
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Report this recipe</DialogTitle>
          <DialogDescription>What&apos;s wrong with it?</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            if (!reason) return;
            run(() => reportRecipe(recipeId, reason), {
              success: "Thanks. We'll take a look.",
              onSuccess: () => {
                setOpen(false);
                // It may be hidden now.
                router.push(backHref);
              },
            });
          }}
        >
          <fieldset className="space-y-2">
            <legend className="sr-only">Reason</legend>
            {REASONS.map(([value, label]) => (
              <label
                key={value}
                className="flex cursor-pointer items-center gap-3 rounded-md border border-border p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary-soft"
              >
                <input
                  type="radio"
                  name="reason"
                  value={value}
                  className="size-4 accent-[var(--color-primary)]"
                  checked={reason === value}
                  onChange={() => setReason(value)}
                />
                {label}
              </label>
            ))}
          </fieldset>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!reason || pending}>
              {pending ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : null}
              Send report
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
