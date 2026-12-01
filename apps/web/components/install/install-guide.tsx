"use client";

import { Button } from "@repo/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@repo/ui/tabs";
import { CircleCheck, Download, EllipsisVertical, Share } from "lucide-react";
import { useState, useSyncExternalStore, type ReactNode } from "react";

import {
  getDevice,
  getInstallState,
  promptInstall,
  subscribeInstall,
  type Device,
} from "@/lib/install/install";

const never = () => () => {};

/** How to get the app on a phone, and a button where the browser allows it. */
export function InstallGuide() {
  const state = useSyncExternalStore(
    subscribeInstall,
    getInstallState,
    () => null,
  );
  const device = useSyncExternalStore<Device | null>(
    never,
    getDevice,
    () => null,
  );
  const host = useSyncExternalStore(
    never,
    () => window.location.host,
    () => "",
  );
  // This phone's steps first, until they choose.
  const [chosen, setChosen] = useState<string | null>(null);
  const site = <strong className="break-words">{host || "this site"}</strong>;

  return (
    <div className="space-y-5 text-sm">
      {state === "installed" ? (
        <p className="flex items-start gap-2">
          <CircleCheck
            className="mt-0.5 size-4 shrink-0 text-primary"
            aria-hidden="true"
          />
          Digital Pantry is installed on this device.
        </p>
      ) : null}
      {state === "prompt" && device !== "computer" ? (
        <div className="space-y-2">
          <InstallButton>Install app</InstallButton>
          <p className="text-muted-foreground">Or follow these steps:</p>
        </div>
      ) : null}

      <Tabs
        value={chosen ?? (device === "android" ? "android" : "iphone")}
        onValueChange={setChosen}
      >
        <TabsList aria-label="Your phone">
          <TabsTrigger value="iphone">iPhone or iPad</TabsTrigger>
          <TabsTrigger value="android">Android</TabsTrigger>
        </TabsList>
        <TabsContent value="iphone">
          <Steps>
            <li>Open {site} in Safari on your iPhone or iPad.</li>
            <li>
              Tap <Control icon={<Share aria-hidden="true" />}>Share</Control>.
              If you don&apos;t see it, tap the menu button beside the address
              first.
            </li>
            <li>
              Scroll down and tap <strong>Add to Home Screen</strong>. If it
              isn&apos;t there, tap <strong>Edit Actions</strong> at the bottom
              to add it.
            </li>
            <li>
              Turn on <strong>Open as Web App</strong> if you see it, then tap{" "}
              <strong>Add</strong>.
            </li>
            <li>
              Open <strong>Pantry</strong> from your home screen and log in.
            </li>
          </Steps>
        </TabsContent>
        <TabsContent value="android">
          <Steps>
            <li>Open {site} in Chrome on your phone.</li>
            <li>
              Tap the{" "}
              <Control icon={<EllipsisVertical aria-hidden="true" />}>
                menu
              </Control>{" "}
              at the top right.
            </li>
            <li>
              Tap <strong>Add to Home screen</strong> or{" "}
              <strong>Install app</strong>.
            </li>
            <li>
              Tap <strong>Install</strong>.
            </li>
            <li>
              Open <strong>Pantry</strong> from your home screen or app list,
              and log in if it asks.
            </li>
          </Steps>
        </TabsContent>
      </Tabs>

      {device === "computer" && state !== "installed" ? (
        <div className="space-y-2 border-t border-border pt-4">
          {state === "prompt" ? (
            <InstallButton>Install on this computer</InstallButton>
          ) : (
            <p className="text-muted-foreground">
              On this computer: in Chrome or Edge, open the browser&apos;s menu
              and look for Install. In Safari on a Mac, choose File, then Add to
              Dock.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}

function InstallButton({ children }: { children: ReactNode }) {
  return (
    <Button onClick={() => void promptInstall()}>
      <Download aria-hidden="true" />
      {children}
    </Button>
  );
}

function Steps({ children }: { children: ReactNode }) {
  return (
    <ol className="list-decimal space-y-2 pl-5 marker:font-semibold marker:text-primary">
      {children}
    </ol>
  );
}

/** A button's name with its icon. */
function Control({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <strong className="whitespace-nowrap [&_svg]:mr-1 [&_svg]:inline [&_svg]:size-4 [&_svg]:align-text-bottom">
      {icon}
      {children}
    </strong>
  );
}
