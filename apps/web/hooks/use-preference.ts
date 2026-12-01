"use client";

import { toast } from "@repo/ui/toaster";
import { useState, useTransition } from "react";

import { isRedirect } from "@/lib/is-redirect";

/** A remembered choice: applied right away, then saved for next time. */
export function usePreference<T>(
  saved: T,
  save: (value: T) => Promise<void>,
  apply?: (value: T) => void,
) {
  const [value, setValue] = useState(saved);
  const [, startTransition] = useTransition();

  function choose(next: T) {
    setValue(next);
    apply?.(next);
    startTransition(async () => {
      try {
        await save(next);
      } catch (error) {
        if (isRedirect(error)) throw error;
        toast.error("Couldn't save this for next time.");
      }
    });
  }

  return [value, choose] as const;
}
