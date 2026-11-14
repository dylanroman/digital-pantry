"use client";

import { Button } from "@repo/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import { Input } from "@repo/ui/input";
import { Loader2, Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormField } from "@/components/form-field";
import { useAction } from "@/hooks/use-action";
import { deletePantry, renamePantry } from "@/lib/actions/pantries";
import type { Pantry } from "@/lib/api/types";

/** Owner-only actions: rename and delete. */
export function PantrySettings({ pantry }: { pantry: Pantry }) {
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [name, setName] = useState(pantry.pantryName);
  const [error, setError] = useState<string>();
  const { pending, run } = useAction();
  const router = useRouter();

  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setName(pantry.pantryName);
          setError(undefined);
          setRenaming(true);
        }}
      >
        <Pencil aria-hidden="true" />
        Rename
      </Button>
      <Button
        variant="ghost"
        className="text-destructive hover:bg-destructive-soft hover:text-destructive"
        onClick={() => setDeleting(true)}
        disabled={pending}
      >
        <Trash2 aria-hidden="true" />
        Delete
      </Button>

      <Dialog open={renaming} onOpenChange={setRenaming}>
        <DialogContent>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              run(() => renamePantry(pantry.pantryId, name), {
                success: "Pantry renamed",
                onSuccess: () => setRenaming(false),
                onError: (failure) =>
                  setError(failure.fieldErrors?.pantryName ?? failure.error),
              });
            }}
          >
            <DialogHeader>
              <DialogTitle>Rename pantry</DialogTitle>
              <DialogDescription>
                Everyone in the pantry will see the new name.
              </DialogDescription>
            </DialogHeader>
            <FormField id="rename-pantry" label="Name" error={error}>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={100}
                required
              />
            </FormField>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setRenaming(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={pending || !name.trim()}>
                {pending ? (
                  <Loader2 className="animate-spin" aria-hidden="true" />
                ) : null}
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${pantry.pantryName}?`}
        description="This permanently deletes the pantry, its food list, its members, and its invites. Foods in the catalog aren't affected."
        confirmLabel="Delete pantry"
        onConfirm={() =>
          run(() => deletePantry(pantry.pantryId), {
            success: `Deleted ${pantry.pantryName}`,
            onSuccess: () => router.push("/pantries"),
          })
        }
      />
    </>
  );
}
