"use client";

import { Button } from "@repo/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import { useEffect, useState, useSyncExternalStore } from "react";

import { WELCOME_COOKIE } from "@/lib/auth/routes";
import { isRunningAsApp } from "@/lib/install/install";

import { InstallGuide } from "./install-guide";

const forget = () => {
  document.cookie = `${WELCOME_COOKIE}=; path=/; max-age=0`;
};

/** After creating an account: how to get the app. Shown until it's closed. */
export function WelcomeDialog({ firstName }: { firstName: string }) {
  const [open, setOpen] = useState(true);
  // Already in it? Then there's nothing to get.
  const inApp = useSyncExternalStore(
    () => () => {},
    isRunningAsApp,
    () => true,
  );
  useEffect(() => {
    if (isRunningAsApp()) forget();
  }, []);

  const close = () => {
    forget();
    setOpen(false);
  };
  return (
    <Dialog
      open={open && !inApp}
      onOpenChange={(next) => (next ? null : close())}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Welcome, {firstName}!</DialogTitle>
          <DialogDescription>
            Get Digital Pantry on your phone. It&apos;s free, and you don&apos;t
            need an app store.
          </DialogDescription>
        </DialogHeader>
        <InstallGuide />
        <p className="mt-5 text-sm text-muted-foreground">
          You can find these steps later under Account.
        </p>
        <DialogFooter>
          <Button onClick={close}>Continue</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
