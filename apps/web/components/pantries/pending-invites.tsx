"use client";

import { Button } from "@repo/ui/button";
import { Check, Mail, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { useAction } from "@/hooks/use-action";
import { respondToInvite } from "@/lib/actions/pantries";
import type { PantryInvite } from "@/lib/api/types";

export function PendingInvites({ invites }: { invites: PantryInvite[] }) {
  return (
    <section
      aria-labelledby="invites-heading"
      className="mb-8 rounded-lg border border-warning-border bg-warning-soft/60 p-4 sm:p-5"
    >
      <h2
        id="invites-heading"
        className="mb-3 flex items-center gap-2 font-semibold"
      >
        <Mail className="size-4" aria-hidden="true" />
        {invites.length === 1
          ? "You have an invite"
          : `You have ${invites.length} invites`}
      </h2>
      <ul className="space-y-2">
        {invites.map((invite) => (
          <InviteRow
            key={`${invite.pantryId}:${invite.userId}`}
            invite={invite}
          />
        ))}
      </ul>
    </section>
  );
}

function InviteRow({ invite }: { invite: PantryInvite }) {
  const { pending, run } = useAction();
  const [choice, setChoice] = useState<"ACCEPTED" | "DECLINED">();
  const router = useRouter();

  function respond(status: "ACCEPTED" | "DECLINED") {
    setChoice(status);
    run(() => respondToInvite(invite.pantryId, invite.userId, status), {
      success:
        status === "ACCEPTED"
          ? `You joined “${invite.pantryName}”`
          : `Declined the invite to “${invite.pantryName}”`,
      onSuccess: () => {
        if (status === "ACCEPTED") router.push(`/pantries/${invite.pantryId}`);
      },
    });
  }

  return (
    <li className="flex flex-col gap-3 rounded-md bg-card p-3 shadow-card sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm">
        <span className="font-medium">
          {invite.invitedBy.firstName} {invite.invitedBy.lastName}
        </span>{" "}
        invited you to{" "}
        <span className="font-semibold">{invite.pantryName}</span>
      </p>
      <div className="flex gap-2">
        <Button
          size="sm"
          onClick={() => respond("ACCEPTED")}
          disabled={pending}
        >
          <Check aria-hidden="true" />
          {pending && choice === "ACCEPTED" ? "Joining…" : "Accept"}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => respond("DECLINED")}
          disabled={pending}
        >
          <X aria-hidden="true" />
          Decline
        </Button>
      </div>
    </li>
  );
}
