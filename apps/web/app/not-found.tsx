import { Button } from "@repo/ui/button";
import Link from "next/link";

import { Brand } from "@/components/brand";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 text-center">
      <Brand className="mb-8" />
      <h1 className="font-display text-3xl font-semibold">Page not found</h1>
      <p className="mt-2 max-w-md text-muted-foreground">
        We looked in every cupboard but couldn&apos;t find that page. It may
        have been deleted, or you may not have access to it.
      </p>
      <Button className="mt-6" asChild>
        <Link href="/pantries">Back to your pantries</Link>
      </Button>
    </main>
  );
}
