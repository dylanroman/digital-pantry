import { Badge } from "@repo/ui/badge";
import { Landmark, PenLine, Tag } from "lucide-react";

import type { FoodSummary, UsdaDataType } from "@/lib/api/types";
import { formatQuantity } from "@/lib/decimal";

export const USDA_DATASET_LABEL: Record<UsdaDataType, string> = {
  BRANDED: "Branded Foods",
  FOUNDATION: "Foundation Foods",
  SR_LEGACY: "SR Legacy",
};

/** Foundation and SR Legacy foods are generic: "Bananas, raw", no brand. */
export const isGenericUsda = (dataType: UsdaDataType | null | undefined) =>
  dataType === "FOUNDATION" || dataType === "SR_LEGACY";

export function SourceBadge({
  food,
}: {
  food: Pick<FoodSummary, "sourceType" | "fdcId" | "usdaDataType">;
}) {
  const generic = isGenericUsda(food.usdaDataType);
  const dataset = food.usdaDataType
    ? `USDA ${USDA_DATASET_LABEL[food.usdaDataType]}`
    : "USDA";
  return food.sourceType === "USDA_BRANDED" ? (
    <Badge
      variant="success"
      title={
        food.fdcId ? `${dataset}, FoodData Central ID ${food.fdcId}` : dataset
      }
    >
      <Landmark aria-hidden="true" />
      {generic ? "USDA generic" : "USDA"}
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
