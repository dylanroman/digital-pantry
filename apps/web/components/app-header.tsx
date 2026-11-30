import Link from "next/link";

import { Brand } from "./brand";
import { LogoutButton } from "./logout-button";
import { NavLinks } from "./nav-links";

export function AppHeader({ name, email }: { name: string; email: string }) {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link
          href="/pantries"
          className="shrink-0 rounded-md whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          aria-label="Digital Pantry home"
        >
          <Brand compact />
        </Link>
        <NavLinks />
        <div className="flex min-w-0 items-center gap-3">
          <p className="hidden min-w-0 text-right text-sm lg:block">
            <span className="block truncate font-medium" title={email}>
              {name}
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {email}
            </span>
          </p>
          <LogoutButton />
        </div>
      </div>
    </header>
  );
}
