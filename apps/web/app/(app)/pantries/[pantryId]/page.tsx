import { Skeleton } from "@repo/ui/skeleton";
import type { Metadata } from "next";
import { Suspense } from "react";

import { PantryDashboard } from "@/components/pantry/pantry-dashboard";
import { Recommended } from "@/components/recipes/recommended";
import { getCurrentUser, serverGet, serverGetAll } from "@/lib/api/server";
import type {
  Brand,
  Category,
  Nutrient,
  Pantry,
  PantryFood,
  PantryInvite,
  PantryMember,
  Unit,
} from "@/lib/api/types";
import { getPantryView } from "@/lib/preferences/server";

type Props = { params: Promise<{ pantryId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { pantryId } = await params;
  const { data: pantry } = await serverGet<Pantry>(
    `/pantries/${encodeURIComponent(pantryId)}`,
  );
  return { title: pantry.pantryName };
}

export default async function PantryPage({ params }: Props) {
  const { pantryId } = await params;
  const base = `/pantries/${encodeURIComponent(pantryId)}`;

  // 404s (missing pantry, or no access) render the not-found page.
  const { data: pantry } = await serverGet<Pantry>(base);
  const isOwner = pantry.role === "OWNER";

  const [
    user,
    foods,
    members,
    invites,
    units,
    brands,
    nutrients,
    categories,
    savedView,
  ] = await Promise.all([
    getCurrentUser(),
    serverGetAll<PantryFood>(`${base}/foods`, { sortBy: "foodName" }),
    serverGetAll<PantryMember>(`${base}/members`),
    isOwner
      ? serverGetAll<PantryInvite>(`${base}/invites`, { status: "PENDING" })
      : Promise.resolve([]),
    serverGetAll<Unit>("/units"),
    serverGetAll<Brand>("/brands"),
    serverGetAll<Nutrient>("/nutrients"),
    serverGetAll<Category>("/categories"),
    getPantryView(),
  ]);

  return (
    <PantryDashboard
      pantry={pantry}
      foods={foods}
      members={members}
      invites={invites}
      currentUserId={user.userId}
      lookups={{ units, brands, nutrients, categories }}
      savedView={savedView}
      recommended={
        foods.length > 0 ? (
          <Suspense fallback={<Skeleton className="h-48 rounded-lg" />}>
            <Recommended pantry={pantry} limit={3} linkToAll />
          </Suspense>
        ) : null
      }
    />
  );
}
