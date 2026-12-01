"use client";

import { useEffect } from "react";

import { watchInstall } from "@/lib/install/install";

/** In the root layout, so the install prompt is caught on any page. */
export function InstallWatcher() {
  useEffect(() => watchInstall(), []);
  return null;
}
