import type { Metadata } from "next";

import { GroceryList } from "@/components/groceries/grocery-list";
import { PageHeader } from "@/components/page-header";
import { serverGetAll } from "@/lib/api/server";
import type { GroceryItem } from "@/lib/api/types";

export const metadata: Metadata = { title: "Grocery list" };

export default async function GroceryListPage() {
  const items = await serverGetAll<GroceryItem>("/grocery-items");
  return (
    <>
      <PageHeader
        title="Grocery list"
        description="Foods you've used up or removed. They come off the list when you add them back to the pantry."
      />
      <GroceryList items={items} />
    </>
  );
}
