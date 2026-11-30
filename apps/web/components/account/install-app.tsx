"use client";

import { Button } from "@repo/ui/button";
import { Download } from "lucide-react";
import { useSyncExternalStore } from "react";

import {
  getInstallState,
  promptInstall,
  subscribeInstall,
} from "@/lib/install/install";

/** Installs the site as an app, or says how in browsers that can't be asked. */
export function InstallApp() {
  const state = useSyncExternalStore(
    subscribeInstall,
    getInstallState,
    () => null,
  );

  if (state === "prompt") {
    return (
      <Button onClick={() => void promptInstall()}>
        <Download aria-hidden="true" />
        Install app
      </Button>
    );
  }
  return (
    <p className="text-sm text-muted-foreground">
      {state === "installed"
        ? "Digital Pantry is installed on this device."
        : state === "ios"
          ? "In Safari, tap Share, then Add to Home Screen."
          : state === "manual"
            ? "Open your browser's menu and choose Install app or Add to Home screen. On a Mac in Safari, choose File, then Add to Dock."
            : null}
    </p>
  );
}
