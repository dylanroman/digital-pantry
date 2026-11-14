"use client";

import { Button } from "@repo/ui/button";
import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";

type ErrorPanelProps = {
  title: string;
  description: string;
  error: Error & { digest?: string };
  retry: () => void;
};

export function ErrorPanel({
  title,
  description,
  error,
  retry,
}: ErrorPanelProps) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div
      role="alert"
      className="mx-auto flex max-w-md flex-col items-center rounded-lg border border-border bg-card px-6 py-12 text-center shadow-card"
    >
      <span className="mb-4 grid size-14 place-items-center rounded-full bg-destructive-soft text-destructive-soft-foreground">
        <TriangleAlert className="size-7" aria-hidden="true" />
      </span>
      <h1 className="font-display text-2xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{description}</p>
      {error.digest ? (
        <p className="mt-2 text-xs text-muted-foreground">
          Reference: {error.digest}
        </p>
      ) : null}
      <div className="mt-6 flex flex-col gap-2 sm:flex-row">
        <Button onClick={() => retry()}>Try again</Button>
        <Button variant="outline" asChild>
          <Link href="/pantries">Go to your pantries</Link>
        </Button>
      </div>
    </div>
  );
}
