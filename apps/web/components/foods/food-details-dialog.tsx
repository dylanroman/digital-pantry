"use client";

import { Alert } from "@repo/ui/alert";
import { Badge } from "@repo/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import { Skeleton } from "@repo/ui/skeleton";
import { CircleAlert } from "lucide-react";
import { useEffect, useState } from "react";

import { getFoodDetail } from "@/lib/actions/pantries";
import type { FoodDetail, FoodSummary } from "@/lib/api/types";
import { formatQuantity } from "@/lib/decimal";
import { simpleFood } from "@/lib/food-name";

import { SourceBadge, USDA_DATASET_LABEL, describeServing } from "./food-meta";

type State =
  | { status: "loading" }
  | { status: "loaded"; food: FoodDetail }
  | { status: "error"; message: string };

/** Attributes, nutrition facts and source details for one food. */
export function FoodDetailsDialog({
  food,
  onClose,
}: {
  food: FoodSummary | null;
  onClose: () => void;
}) {
  const simple = food ? simpleFood(food) : null;
  return (
    <Dialog
      open={food !== null}
      onOpenChange={(open) => (open ? null : onClose())}
    >
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{simple?.name ?? "Food details"}</DialogTitle>
          <DialogDescription>
            Nutrition per serving and where this food comes from.
          </DialogDescription>
        </DialogHeader>
        {simple && simple.attributes.length > 0 ? (
          <section aria-labelledby="food-attributes" className="mb-5">
            <h3
              id="food-attributes"
              className="mb-2 text-sm text-muted-foreground"
            >
              Attributes
            </h3>
            <ul
              aria-labelledby="food-attributes"
              className="flex flex-wrap gap-1.5"
            >
              {simple.attributes.map((attribute) => (
                <li key={attribute} className="min-w-0">
                  <Badge className="whitespace-normal">{attribute}</Badge>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {food ? (
          <FoodDetailsBody
            key={food.foodId}
            foodId={food.foodId}
            shownAs={simple?.name ?? food.foodName}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function FoodDetailsBody({
  foodId,
  shownAs,
}: {
  foodId: string;
  shownAs: string;
}) {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    getFoodDetail(foodId)
      .then((result) => {
        if (cancelled) return;
        setState(
          result.ok
            ? { status: "loaded", food: result.data }
            : { status: "error", message: result.error },
        );
      })
      .catch(() => {
        if (!cancelled)
          setState({ status: "error", message: "Couldn't load this food." });
      });
    return () => {
      cancelled = true;
    };
  }, [foodId]);

  if (state.status === "loading") {
    return (
      <div className="space-y-3" aria-busy="true">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <Alert variant="error">
        <CircleAlert aria-hidden="true" />
        <p>{state.message}</p>
      </Alert>
    );
  }

  const { food } = state;
  const serving = describeServing(food);
  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        {food.foodName === shownAs ? null : (
          <div className="col-span-2">
            <dt className="text-muted-foreground">USDA name</dt>
            <dd className="mt-1 font-medium break-words">{food.foodName}</dd>
          </div>
        )}
        <div>
          <dt className="text-muted-foreground">Source</dt>
          <dd className="mt-1">
            <SourceBadge food={food} />
          </dd>
        </div>
        {food.usdaDataType ? (
          <div>
            <dt className="text-muted-foreground">USDA dataset</dt>
            <dd className="mt-1 font-medium">
              {USDA_DATASET_LABEL[food.usdaDataType]}
            </dd>
          </div>
        ) : null}
        <div>
          <dt className="text-muted-foreground">Brand</dt>
          <dd className="mt-1 font-medium">{food.brand?.brandName ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">USDA category</dt>
          <dd className="mt-1 font-medium">
            {food.category?.categoryName ?? "—"}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Serving size</dt>
          <dd className="mt-1 font-medium">{serving ?? "—"}</dd>
        </div>
        {food.fdcId ? (
          <div>
            <dt className="text-muted-foreground">FoodData Central ID</dt>
            <dd className="mt-1 font-medium tabular-nums">
              <a
                className="text-primary underline-offset-4 hover:underline"
                href={`https://fdc.nal.usda.gov/food-details/${food.fdcId}/nutrients`}
                target="_blank"
                rel="noreferrer"
              >
                {food.fdcId}
              </a>
            </dd>
          </div>
        ) : null}
        {food.lastSyncedAt ? (
          <div>
            <dt className="text-muted-foreground">Imported from USDA</dt>
            <dd className="mt-1 font-medium">
              {new Date(food.lastSyncedAt).toLocaleDateString(undefined, {
                dateStyle: "medium",
              })}
            </dd>
          </div>
        ) : null}
      </dl>

      {food.nutrients.length === 0 ? (
        <p className="rounded-md bg-muted px-4 py-3 text-sm text-muted-foreground">
          No nutrition information recorded for this food.
        </p>
      ) : (
        <div className="overflow-hidden rounded-md border border-border">
          <table className="w-full text-sm">
            <caption className="sr-only">Nutrition per serving</caption>
            <thead className="bg-muted text-left text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  Nutrient
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Per serving
                </th>
              </tr>
            </thead>
            <tbody>
              {food.nutrients.map((n) => (
                <tr key={n.nutrientId} className="border-t border-border">
                  <th scope="row" className="px-3 py-2 text-left font-normal">
                    {n.nutrientName}
                  </th>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {formatQuantity(n.amount)} {n.unit.unitName}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
