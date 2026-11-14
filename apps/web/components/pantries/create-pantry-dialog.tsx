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
import { Input } from "@repo/ui/input";
import { Loader2, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { FormField } from "@/components/form-field";
import { useAction } from "@/hooks/use-action";
import { createPantry } from "@/lib/actions/pantries";

export function CreatePantryButton({
  label = "New pantry",
}: {
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();
  const { pending, run } = useAction();
  const router = useRouter();

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setName("");
      setError(undefined);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button>
          <Plus aria-hidden="true" />
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            run(() => createPantry(name), {
              success: (pantry) => `Created “${pantry.pantryName}”`,
              onSuccess: (pantry) => {
                onOpenChange(false);
                router.push(`/pantries/${pantry.pantryId}`);
              },
              onError: (failure) =>
                setError(failure.fieldErrors?.pantryName ?? failure.error),
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>New pantry</DialogTitle>
            <DialogDescription>
              You&apos;ll be its owner, and you can invite others once it
              exists.
            </DialogDescription>
          </DialogHeader>
          <FormField id="pantryName" label="Name" error={error}>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Home Kitchen"
              maxLength={100}
              autoFocus
              required
            />
          </FormField>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={pending || !name.trim()}>
              {pending ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : null}
              Create pantry
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
