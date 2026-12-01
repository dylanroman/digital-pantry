"use client";

import { Alert } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@repo/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@repo/ui/tabs";
import {
  CheckCircle2,
  CircleAlert,
  Loader2,
  Minus,
  PackageMinus,
  Trash2,
} from "lucide-react";
import { useState, useTransition } from "react";

import { useAction } from "@/hooks/use-action";
import {
  consumePantryFood,
  findPantryFoodsByBarcode,
  removePantryFood,
} from "@/lib/actions/pantries";
import type { PantryFood } from "@/lib/api/types";
import { compareQuantity, formatQuantity } from "@/lib/decimal";
import { shortName } from "@/lib/food-name";

import { BarcodeScanner } from "./barcode-scanner";
import { VoicePanel } from "./voice-panel";

type RemoveItemsDialogProps = {
  pantryId: string;
  pantryName: string;
  foods: PantryFood[];
};

/** What happened to a scanned item in this dialog. */
type Outcome = { kind: "used"; left: string } | { kind: "removed" };

/**
 * Take things out of the pantry: scan a package's barcode to use one or
 * remove it (stays open for the next scan), or say what you used up.
 */
export function RemoveItemsDialog({
  pantryId,
  pantryName,
  foods,
}: RemoveItemsDialogProps) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState("barcode");

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) setTab("barcode");
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <PackageMinus aria-hidden="true" />
          Remove items
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Use or remove items</DialogTitle>
          <DialogDescription>
            Scan the barcode of something you&apos;re using up or throwing away,
            or say what you used, to update {pantryName}.
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList>
              <TabsTrigger value="barcode">Barcode</TabsTrigger>
              <TabsTrigger value="voice">Voice</TabsTrigger>
            </TabsList>
            <TabsContent value="barcode">
              <ScanOut pantryId={pantryId} pantryName={pantryName} />
            </TabsContent>
            <TabsContent value="voice">
              <VoicePanel
                mode="remove"
                pantryId={pantryId}
                pantryName={pantryName}
                foods={foods}
                onDone={() => onOpenChange(false)}
              />
            </TabsContent>
          </Tabs>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ScanOut({
  pantryId,
  pantryName,
}: Omit<RemoveItemsDialogProps, "foods">) {
  const [code, setCode] = useState<string | null>(null);
  const [items, setItems] = useState<PantryFood[]>([]);
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({});
  const [error, setError] = useState<string>();
  const [looking, startLookup] = useTransition();
  const [busyId, setBusyId] = useState<string>();
  const { pending, run } = useAction();

  function lookup(scanned: string) {
    setError(undefined);
    startLookup(async () => {
      const result = await findPantryFoodsByBarcode(pantryId, scanned);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setCode(scanned);
      setItems(result.data);
      setOutcomes({});
    });
  }

  function consumeOne(item: PantryFood) {
    const name = shortName(item.food);
    setBusyId(item.foodId);
    // Less than one left (or none): use what's there, which removes it.
    const amount =
      compareQuantity(item.quantity, "1") < 0 ? item.quantity : "1";
    if (compareQuantity(amount, "0") <= 0) {
      remove(item);
      return;
    }
    run(() => consumePantryFood(pantryId, item.foodId, amount), {
      success: (result) =>
        result.removed
          ? `Used the last of ${name}. It's been removed from ${pantryName}.`
          : `Used 1 ${name}. ${formatQuantity(result.quantity)} left.`,
      onSuccess: (result) => {
        setOutcomes((current) => ({
          ...current,
          [item.foodId]: result.removed
            ? { kind: "removed" }
            : { kind: "used", left: result.quantity },
        }));
        setItems((current) =>
          current.map((row) =>
            row.foodId === item.foodId
              ? { ...row, quantity: result.quantity }
              : row,
          ),
        );
      },
    });
  }

  function remove(item: PantryFood) {
    setBusyId(item.foodId);
    run(() => removePantryFood(pantryId, item.foodId), {
      success: `Removed ${shortName(item.food)} from ${pantryName}`,
      onSuccess: () =>
        setOutcomes((current) => ({
          ...current,
          [item.foodId]: { kind: "removed" },
        })),
    });
  }

  return (
    <div className="space-y-4">
      <BarcodeScanner onCode={lookup} busy={looking || pending} />

      {error ? (
        <Alert variant="error">
          <CircleAlert aria-hidden="true" />
          <p>{error}</p>
        </Alert>
      ) : null}

      <div aria-live="polite" aria-busy={looking}>
        {looking ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Looking for it in {pantryName}…
          </p>
        ) : code === null ? null : items.length === 0 ? (
          <p className="rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground">
            Nothing in {pantryName} has barcode {code}. It may have been added
            by name or as a custom food; find it on the pantry page instead.
          </p>
        ) : (
          <ul
            aria-label="Scanned items"
            className="divide-y divide-border rounded-md border border-border"
          >
            {items.map((item) => {
              const outcome = outcomes[item.foodId];
              const name = shortName(item.food);
              const removed = outcome?.kind === "removed";
              const busy = pending && busyId === item.foodId;
              return (
                <li
                  key={item.foodId}
                  className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="font-medium break-words">{name}</p>
                    <p className="text-sm text-muted-foreground">
                      {item.food.brand ? `${item.food.brand.brandName} · ` : ""}
                      {removed ? (
                        <span className="inline-flex items-center gap-1 text-primary">
                          <CheckCircle2 className="size-4" aria-hidden="true" />
                          Removed from the pantry
                        </span>
                      ) : (
                        `In pantry: ${formatQuantity(item.quantity)}`
                      )}
                    </p>
                  </div>
                  {removed ? null : (
                    <div className="flex shrink-0 gap-2">
                      <Button
                        size="sm"
                        onClick={() => consumeOne(item)}
                        disabled={pending}
                        aria-label={`Use 1 ${name}`}
                      >
                        {busy ? (
                          <Loader2
                            className="animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <Minus aria-hidden="true" />
                        )}
                        Use 1
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-destructive hover:bg-destructive-soft hover:text-destructive"
                        onClick={() => remove(item)}
                        disabled={pending}
                        aria-label={`Remove ${name} from the pantry`}
                      >
                        <Trash2 aria-hidden="true" />
                        Remove all
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
