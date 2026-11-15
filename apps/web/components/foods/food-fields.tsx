"use client";

import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/input";
import { Label } from "@repo/ui/label";
import { NativeSelect } from "@repo/ui/native-select";
import { Plus, X } from "lucide-react";

import { FormField } from "@/components/form-field";
import type { FieldErrors } from "@/lib/action-result";
import type { FoodInput } from "@/lib/actions/foods";
import type {
  Brand,
  Category,
  FoodDetail,
  Nutrient,
  Unit,
} from "@/lib/api/types";
import { formatQuantity } from "@/lib/decimal";

export interface FoodLookups {
  units: Unit[];
  brands: Brand[];
  nutrients: Nutrient[];
  /** USDA FoodData Central branded-food categories. */
  categories: Category[];
}

export interface FoodFormValues {
  foodName: string;
  brandId: string;
  categoryId: string;
  servingSize: string;
  servingSizeUnitId: string;
  nutrients: { key: number; nutrientId: string; amount: string }[];
}

export const EMPTY_FOOD: FoodFormValues = {
  foodName: "",
  brandId: "",
  categoryId: "",
  servingSize: "",
  servingSizeUnitId: "",
  nutrients: [],
};

export function foodToFormValues(food: FoodDetail): FoodFormValues {
  return {
    foodName: food.foodName,
    brandId: food.brand?.brandId ?? "",
    categoryId: food.category?.categoryId ?? "",
    servingSize: food.servingSize ? formatQuantity(food.servingSize) : "",
    servingSizeUnitId: food.servingSizeUnit?.unitId ?? "",
    nutrients: food.nutrients.map((n, i) => ({
      key: i,
      nutrientId: n.nutrientId,
      amount: n.amount.replace(/\.?0+$/, ""),
    })),
  };
}

/** Empty strings become null; blank nutrient rows are dropped. */
export function formValuesToInput(values: FoodFormValues): FoodInput {
  return {
    foodName: values.foodName,
    brandId: values.brandId || null,
    categoryId: values.categoryId || null,
    servingSize: values.servingSize.trim() || null,
    servingSizeUnitId: values.servingSizeUnitId || null,
    nutrients: values.nutrients
      .filter((n) => n.nutrientId && n.amount.trim())
      .map((n) => ({ nutrientId: n.nutrientId, amount: n.amount.trim() })),
  };
}

type FoodFieldsProps = {
  idPrefix: string;
  values: FoodFormValues;
  onChange: (values: FoodFormValues) => void;
  lookups: FoodLookups;
  errors?: FieldErrors;
};

/** Fields for a user-defined food. Everything except the name is optional. */
export function FoodFields({
  idPrefix,
  values,
  onChange,
  lookups,
  errors,
}: FoodFieldsProps) {
  const set = <K extends keyof FoodFormValues>(
    key: K,
    value: FoodFormValues[K],
  ) => onChange({ ...values, [key]: value });
  const nextKey = Math.max(0, ...values.nutrients.map((n) => n.key)) + 1;
  const usedNutrients = new Set(values.nutrients.map((n) => n.nutrientId));
  const nutrientErrors = Object.entries(errors ?? {})
    .filter(([field]) => field.startsWith("nutrients"))
    .map(([, message]) => message);

  return (
    <div className="space-y-4">
      <FormField id={`${idPrefix}-name`} label="Name" error={errors?.foodName}>
        <Input
          value={values.foodName}
          onChange={(e) => set("foodName", e.target.value)}
          placeholder="e.g. Grandma's granola"
          maxLength={200}
          required
        />
      </FormField>

      <FormField
        id={`${idPrefix}-category`}
        label="Category"
        optional
        hint="Categories come from the USDA FoodData Central database."
        error={errors?.categoryId}
      >
        <NativeSelect
          value={values.categoryId}
          onChange={(e) => set("categoryId", e.target.value)}
        >
          <option value="">No category</option>
          {lookups.categories.map((c) => (
            <option key={c.categoryId} value={c.categoryId}>
              {c.categoryName}
            </option>
          ))}
        </NativeSelect>
      </FormField>

      <FormField
        id={`${idPrefix}-brand`}
        label="Brand"
        optional
        error={errors?.brandId}
      >
        <NativeSelect
          value={values.brandId}
          onChange={(e) => set("brandId", e.target.value)}
        >
          <option value="">No brand</option>
          {lookups.brands.map((b) => (
            <option key={b.brandId} value={b.brandId}>
              {b.brandName}
            </option>
          ))}
        </NativeSelect>
      </FormField>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">
          Serving size{" "}
          <span className="font-normal text-muted-foreground">(optional)</span>
        </legend>
        <div className="grid grid-cols-[1fr_8rem] gap-2">
          <Input
            aria-label="Serving size amount"
            inputMode="decimal"
            placeholder="e.g. 55"
            value={values.servingSize}
            onChange={(e) => set("servingSize", e.target.value)}
            aria-invalid={errors?.servingSize ? true : undefined}
          />
          <NativeSelect
            aria-label="Serving size unit"
            value={values.servingSizeUnitId}
            onChange={(e) => set("servingSizeUnitId", e.target.value)}
            aria-invalid={errors?.servingSizeUnitId ? true : undefined}
          >
            <option value="">Unit</option>
            {lookups.units.map((u) => (
              <option key={u.unitId} value={u.unitId}>
                {u.unitName}
              </option>
            ))}
          </NativeSelect>
        </div>
        {errors?.servingSize || errors?.servingSizeUnitId ? (
          <p className="text-sm text-destructive">
            {errors.servingSize ?? errors.servingSizeUnitId}
          </p>
        ) : null}
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">
          Nutrition per serving{" "}
          <span className="font-normal text-muted-foreground">(optional)</span>
        </legend>
        {values.nutrients.length === 0 ? (
          <p className="text-sm text-muted-foreground">No nutrients added.</p>
        ) : (
          <ul className="space-y-2">
            {values.nutrients.map((row, index) => {
              const unit = lookups.nutrients.find(
                (n) => n.nutrientId === row.nutrientId,
              )?.unit.unitName;
              return (
                <li
                  key={row.key}
                  className="grid grid-cols-[1fr_7rem_auto] items-center gap-2"
                >
                  <Label
                    className="sr-only"
                    htmlFor={`${idPrefix}-nutrient-${row.key}`}
                  >
                    Nutrient {index + 1}
                  </Label>
                  <NativeSelect
                    id={`${idPrefix}-nutrient-${row.key}`}
                    value={row.nutrientId}
                    onChange={(e) =>
                      set(
                        "nutrients",
                        values.nutrients.map((n) =>
                          n.key === row.key
                            ? { ...n, nutrientId: e.target.value }
                            : n,
                        ),
                      )
                    }
                  >
                    <option value="">Choose…</option>
                    {lookups.nutrients.map((n) => (
                      <option
                        key={n.nutrientId}
                        value={n.nutrientId}
                        disabled={
                          usedNutrients.has(n.nutrientId) &&
                          n.nutrientId !== row.nutrientId
                        }
                      >
                        {n.nutrientName} ({n.unit.unitName})
                      </option>
                    ))}
                  </NativeSelect>
                  <Input
                    aria-label={`Amount${unit ? ` in ${unit}` : ""}`}
                    inputMode="decimal"
                    placeholder={unit ?? "Amount"}
                    value={row.amount}
                    onChange={(e) =>
                      set(
                        "nutrients",
                        values.nutrients.map((n) =>
                          n.key === row.key
                            ? { ...n, amount: e.target.value }
                            : n,
                        ),
                      )
                    }
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove nutrient ${index + 1}`}
                    onClick={() =>
                      set(
                        "nutrients",
                        values.nutrients.filter((n) => n.key !== row.key),
                      )
                    }
                  >
                    <X aria-hidden="true" />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        {nutrientErrors.length > 0 ? (
          <p className="text-sm text-destructive">{nutrientErrors[0]}</p>
        ) : null}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            set("nutrients", [
              ...values.nutrients,
              { key: nextKey, nutrientId: "", amount: "" },
            ])
          }
          disabled={values.nutrients.length >= lookups.nutrients.length}
        >
          <Plus aria-hidden="true" />
          Add nutrient
        </Button>
      </fieldset>
    </div>
  );
}
