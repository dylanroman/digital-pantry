"use client";

import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/input";
import { Crown, Loader2, LogOut, Mail, Send, UserMinus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormField } from "@/components/form-field";
import { useAction } from "@/hooks/use-action";
import {
  inviteMember,
  removeMember,
  revokeInvite,
} from "@/lib/actions/pantries";
import type { Pantry, PantryInvite, PantryMember } from "@/lib/api/types";

type MembersPanelProps = {
  pantry: Pantry;
  members: PantryMember[];
  invites: PantryInvite[];
  currentUserId: string;
};

type Confirm =
  | { kind: "remove"; member: PantryMember }
  | { kind: "leave" }
  | { kind: "revoke"; invite: PantryInvite };

export function MembersPanel({
  pantry,
  members,
  invites,
  currentUserId,
}: MembersPanelProps) {
  const isOwner = pantry.role === "OWNER";
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const { pending, run } = useAction();
  const router = useRouter();

  function onConfirm() {
    if (!confirm) return;
    if (confirm.kind === "remove") {
      const { member } = confirm;
      run(() => removeMember(pantry.pantryId, member.userId), {
        success: `Removed ${member.firstName} from ${pantry.pantryName}`,
      });
    } else if (confirm.kind === "leave") {
      run(() => removeMember(pantry.pantryId, currentUserId), {
        success: `You left ${pantry.pantryName}`,
        onSuccess: () => router.push("/pantries"),
      });
    } else {
      const { invite } = confirm;
      run(() => revokeInvite(pantry.pantryId, invite.userId), {
        success: `Revoked the invite for ${invite.invitee.firstName}`,
      });
    }
    setConfirm(null);
  }

  return (
    <section
      id="members"
      aria-labelledby="members-heading"
      className="scroll-mt-24 space-y-5 rounded-lg border border-border bg-card p-5 shadow-card"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="members-heading" className="font-display text-xl font-semibold">
          Members
        </h2>
        <span className="text-sm text-muted-foreground">{members.length}</span>
      </div>

      <ul className="space-y-2">
        {members.map((member) => {
          const isSelf = member.userId === currentUserId;
          const canRemove = isOwner && member.role !== "OWNER";
          return (
            <li
              key={member.userId}
              className="flex items-center justify-between gap-2"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  aria-hidden="true"
                  className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-soft text-sm font-semibold text-primary-soft-foreground"
                >
                  {member.firstName.charAt(0)}
                  {member.lastName.charAt(0)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {member.firstName} {member.lastName}
                    {isSelf ? (
                      <span className="text-muted-foreground"> (you)</span>
                    ) : null}
                  </p>
                  {member.role === "OWNER" ? (
                    <Badge variant="success" className="mt-0.5">
                      <Crown aria-hidden="true" />
                      Owner
                    </Badge>
                  ) : null}
                </div>
              </div>
              {canRemove ? (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="text-destructive hover:bg-destructive-soft hover:text-destructive"
                  disabled={pending}
                  onClick={() => setConfirm({ kind: "remove", member })}
                  aria-label={`Remove ${member.firstName} ${member.lastName}`}
                >
                  <UserMinus aria-hidden="true" />
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>

      {isOwner ? (
        <>
          <InviteForm pantryId={pantry.pantryId} />
          {invites.length > 0 ? (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">Pending invites</h3>
              <ul className="space-y-2">
                {invites.map((invite) => (
                  <li
                    key={invite.userId}
                    className="flex items-center justify-between gap-2 text-sm"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Mail
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        {invite.invitee.firstName} {invite.invitee.lastName}
                      </span>
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={pending}
                      onClick={() => setConfirm({ kind: "revoke", invite })}
                    >
                      <X aria-hidden="true" />
                      Revoke
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      ) : (
        <Button
          variant="outline"
          className="w-full"
          disabled={pending}
          onClick={() => setConfirm({ kind: "leave" })}
        >
          <LogOut aria-hidden="true" />
          Leave pantry
        </Button>
      )}

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => (open ? null : setConfirm(null))}
        onConfirm={onConfirm}
        {...confirmCopy(confirm, pantry.pantryName)}
      />
    </section>
  );
}

function confirmCopy(confirm: Confirm | null, pantryName: string) {
  switch (confirm?.kind) {
    case "remove":
      return {
        title: `Remove ${confirm.member.firstName}?`,
        description: `${confirm.member.firstName} ${confirm.member.lastName} will lose access to ${pantryName}. You can invite them again later.`,
        confirmLabel: "Remove member",
      };
    case "leave":
      return {
        title: `Leave ${pantryName}?`,
        description:
          "You'll lose access to this pantry until the owner invites you again.",
        confirmLabel: "Leave pantry",
      };
    case "revoke":
      return {
        title: "Revoke this invite?",
        description: `${confirm.invite.invitee.firstName} won't be able to join unless you invite them again.`,
        confirmLabel: "Revoke invite",
      };
    default:
      return { title: "", description: "", confirmLabel: "" };
  }
}

function InviteForm({ pantryId }: { pantryId: string }) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string>();
  const { pending, run } = useAction();

  return (
    <form
      className="space-y-2 border-t border-border pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        setError(undefined);
        run(() => inviteMember(pantryId, email), {
          success: (invite) =>
            `Invited ${invite.invitee.firstName} ${invite.invitee.lastName}`,
          onSuccess: () => setEmail(""),
          onError: (failure) =>
            setError(failure.fieldErrors?.email ?? failure.error),
        });
      }}
    >
      <FormField
        id="invite-email"
        label="Invite someone"
        hint="They need a Digital Pantry account."
        error={error}
      >
        <Input
          type="email"
          placeholder="name@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="off"
          required
        />
      </FormField>
      <Button
        type="submit"
        size="sm"
        className="w-full"
        disabled={pending || !email.trim()}
      >
        {pending ? (
          <Loader2 className="animate-spin" aria-hidden="true" />
        ) : (
          <Send aria-hidden="true" />
        )}
        Send invite
      </Button>
    </form>
  );
}
