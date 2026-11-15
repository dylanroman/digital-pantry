import { Badge } from "@repo/ui/badge";
import { Landmark, PenLine, Tag } from "lucide-react";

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

/** The food's USDA category, if it has one. */
export function CategoryBadge({
  food,
}: {
  food: Pick<FoodSummary, "category">;
}) {
  if (!food.category) return null;
  return (
    <Badge title="USDA FoodData Central category">
      <Tag aria-hidden="true" />
      {food.category.categoryName}
    </Badge>
  );
}
