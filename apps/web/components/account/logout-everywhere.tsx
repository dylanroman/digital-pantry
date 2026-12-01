"use client";

import { Button } from "@repo/ui/button";
import { Loader2, LogOut } from "lucide-react";
import { useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { useAction } from "@/hooks/use-action";
import { logoutEverywhere } from "@/lib/actions/auth";

/** Ends the user's sessions on every device, including this one. */
export function LogoutEverywhere() {
  const [confirming, setConfirming] = useState(false);
  const { pending, run } = useAction();

  return (
    <>
      <Button
        variant="outline"
        disabled={pending}
        onClick={() => setConfirming(true)}
      >
        {pending ? (
          <Loader2 className="animate-spin" aria-hidden="true" />
        ) : (
          <LogOut aria-hidden="true" />
        )}
        Log out everywhere
      </Button>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Log out everywhere?"
        description="You'll be logged out on all of your devices, including this one."
        confirmLabel="Log out everywhere"
        onConfirm={() => {
          setConfirming(false);
          run(() => logoutEverywhere());
        }}
      />
    </>
  );
}
