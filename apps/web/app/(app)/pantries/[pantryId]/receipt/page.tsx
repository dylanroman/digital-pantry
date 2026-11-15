import type { Metadata } from "next";

import { ReceiptScanner } from "@/components/pantry/receipt-scanner";
import { serverGet, serverGetAll } from "@/lib/api/server";
import type { Pantry, PantryFood } from "@/lib/api/types";

type Props = { params: Promise<{ pantryId: string }> };

export const metadata: Metadata = { title: "Scan a receipt" };

export default async function ReceiptPage({ params }: Props) {
  const { pantryId } = await params;
  const base = `/pantries/${encodeURIComponent(pantryId)}`;
  // 404s (missing pantry, or no access) render the not-found page.
  const { data: pantry } = await serverGet<Pantry>(base);
  const foods = await serverGetAll<PantryFood>(`${base}/foods`);

  return (
    <ReceiptScanner
      pantry={pantry}
      stock={Object.fromEntries(foods.map((row) => [row.foodId, row.quantity]))}
    />
  );
}
