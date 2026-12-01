"use client";

import { cn } from "@repo/ui/lib/utils";
import { Apple, Boxes, ChefHat, ShoppingCart, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/pantries", label: "Pantries", icon: Boxes },
  { href: "/grocery-list", label: "Grocery list", icon: ShoppingCart },
  { href: "/recipes", label: "Recipes", icon: ChefHat },
  { href: "/foods", label: "Foods", icon: Apple },
  { href: "/account", label: "Account", icon: UserRound },
] as const;

export function NavLinks() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex items-center sm:gap-1">
      {LINKS.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            // The text is hidden on small screens.
            aria-label={label}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex items-center gap-2 rounded-full px-2 py-2 sm:px-3 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              active
                ? "bg-primary-soft text-primary-soft-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <Icon className="size-4" aria-hidden="true" />
            <span className="hidden whitespace-nowrap md:inline">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
