"use client";

import { ErrorPanel } from "@/components/error-panel";

export default function RootError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <main className="px-4 py-16">
      <ErrorPanel
        title="Something went wrong"
        description="We couldn't load this page. Check that the API is running, then try again."
        error={error}
        retry={retry}
      />
    </main>
  );
}
