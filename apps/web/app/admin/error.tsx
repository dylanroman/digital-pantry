"use client";

import { ErrorPanel } from "@/components/error-panel";

export default function AdminError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <ErrorPanel
      title="Couldn't load this page"
      description="The Digital Pantry API didn't respond as expected. Check that it's running, then try again."
      error={error}
      retry={retry}
    />
  );
}
