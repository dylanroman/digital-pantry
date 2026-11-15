import type { Metadata } from "next";

import { FoodCatalog } from "@/components/foods/food-catalog";
import { FoodEditorButton } from "@/components/foods/food-editor-dialog";
import { PageHeader } from "@/components/page-header";
import { getCurrentUser, serverGetAll, serverGetPage } from "@/lib/api/server";
import type {
  Brand,
  Category,
  FoodSummary,
  Nutrient,
  Unit,
} from "@/lib/api/types";

export const metadata: Metadata = { title: "Foods" };

const SHOW = ["all", "mine", "usda"] as const;
type Show = (typeof SHOW)[number];
const PAGE_SIZE = 24;

export default async function FoodsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    show?: string;
    page?: string;
    category?: string;
  }>;
}) {
  const params = await searchParams;
  const q = (params.q ?? "").trim().slice(0, 100);
  const show: Show = SHOW.includes(params.show as Show)
    ? (params.show as Show)
    : "all";
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  // Only well-formed ids are sent to the API (anything else is ignored).
  const categoryId = /^[0-9a-f-]{36}$/i.test(params.category ?? "")
    ? params.category
    : undefined;

  const [user, result, units, brands, nutrients, categories] =
    await Promise.all([
      getCurrentUser(),
      serverGetPage<FoodSummary>("/foods", {
        search: q || undefined,
        mine: show === "mine" ? true : undefined,
        sourceType: show === "usda" ? "USDA_BRANDED" : undefined,
        categoryId,
        page,
        pageSize: PAGE_SIZE,
        sortBy: "foodName",
      }),
      serverGetAll<Unit>("/units"),
      serverGetAll<Brand>("/brands"),
      serverGetAll<Nutrient>("/nutrients"),
      serverGetAll<Category>("/categories"),
    ]);

  return (
    <>
      <PageHeader
        title="Foods"
        description="USDA foods, the foods you've created, and foods shared through your pantries."
        actions={
          <FoodEditorButton
            lookups={{ units, brands, nutrients, categories }}
          />
        }
      />
      <FoodCatalog
        foods={result.items}
        meta={result.meta}
        query={q}
        show={show}
        categoryId={categoryId ?? ""}
        currentUserId={user.userId}
        lookups={{ units, brands, nutrients, categories }}
      />
    </>
  );
}
