import { Badge } from "@repo/ui/badge";
import { Landmark, PenLine } from "lucide-react";

import type { FoodSummary } from "@/lib/api/types";
import { formatQuantity } from "@/lib/decimal";

export function SourceBadge({
  food,
}: {
  food: Pick<FoodSummary, "sourceType" | "fdcId">;
}) {
  return food.sourceType === "USDA_BRANDED" ? (
    <Badge
      variant="success"
      title={food.fdcId ? `FoodData Central ID ${food.fdcId}` : undefined}
    >
      <Landmark aria-hidden="true" />
      USDA
    </Badge>
  ) : (
    <Badge variant="warning">
      <PenLine aria-hidden="true" />
      Custom
    </Badge>
  );
}

/** "40 g", or null when the food has no serving size. */
export function describeServing(
  food: Pick<FoodSummary, "servingSize" | "servingSizeUnit">,
) {
  if (!food.servingSize || !food.servingSizeUnit) return null;
  return `${formatQuantity(food.servingSize)} ${food.servingSizeUnit.unitName}`;
}
