import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { CreatePantryButton } from "@/components/pantries/create-pantry-dialog";
import { PantryList } from "@/components/pantries/pantry-list";
import { PendingInvites } from "@/components/pantries/pending-invites";
import { getCurrentUser, serverGetAll } from "@/lib/api/server";
import type { Pantry, PantryInvite } from "@/lib/api/types";

export const metadata: Metadata = { title: "Your pantries" };

export default async function PantriesPage() {
  const user = await getCurrentUser();
  const [pantries, invites] = await Promise.all([
    serverGetAll<Pantry>("/pantries", { sortBy: "pantryName" }),
    serverGetAll<PantryInvite>("/invites", { status: "PENDING" }),
  ]);

  return (
    <>
      <PageHeader
        eyebrow={`Hi, ${user.firstName}`}
        title="Your pantries"
        description="Pantries you own or share with others."
        actions={<CreatePantryButton />}
      />
      {invites.length > 0 ? <PendingInvites invites={invites} /> : null}
      <PantryList pantries={pantries} />
    </>
  );
}
