"use client";

import { toast } from "@repo/ui/toaster";
import { useTransition } from "react";

import type { ActionResult } from "@/lib/action-result";

type Failure = Extract<ActionResult<unknown>, { ok: false }>;

interface RunOptions<T> {
  /** Toast shown on success (omit for none). */
  success?: string | ((data: T) => string);
  onSuccess?: (data: T) => void;
  /** Handle the failure yourself; otherwise its message is shown as a toast. */
  onError?: (failure: Failure) => void;
}

/** Runs a Server Action in a transition and reports the outcome. */
export function useAction() {
  const [pending, startTransition] = useTransition();

  function run<T>(
    action: () => Promise<ActionResult<T>>,
    options: RunOptions<T> = {},
  ) {
    startTransition(async () => {
      let result: ActionResult<T>;
      try {
        result = await action();
      } catch (error) {
        // Redirects (e.g. expired session) are thrown by Next.js and must
        // propagate; anything else is unexpected.
        if (isRedirect(error)) throw error;
        toast.error("Something went wrong. Please try again.");
        return;
      }
      if (result.ok) {
        const message =
          typeof options.success === "function"
            ? options.success(result.data)
            : options.success;
        if (message) toast.success(message);
        options.onSuccess?.(result.data);
      } else if (options.onError) {
        options.onError(result);
      } else {
        toast.error(result.error);
      }
    });
  }

  return { pending, run };
}

/** Next.js redirects (e.g. an expired session) are thrown and must propagate. */
export function isRedirect(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof (error as { digest?: unknown }).digest === "string" &&
    (error as { digest: string }).digest.startsWith("NEXT_REDIRECT")
  );
}
