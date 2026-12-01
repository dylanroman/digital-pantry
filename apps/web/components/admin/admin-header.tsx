import { Button } from "@repo/ui/button";
import { cn } from "@repo/ui/lib/utils";
import { LogOut } from "lucide-react";
import Link from "next/link";

import { PageHeader } from "@/components/page-header";
import { adminLogout } from "@/lib/actions/admin";

const PAGES = [
  { href: "/admin", label: "Users" },
  { href: "/admin/retention", label: "Retention" },
  { href: "/admin/recipes", label: "Recipes" },
] as const;

export function AdminHeader({
  email,
  current,
}: {
  email: string;
  current: (typeof PAGES)[number]["href"];
}) {
  return (
    <>
      <PageHeader
        title="Admin"
        description={email}
        actions={
          <form action={adminLogout}>
            <Button type="submit" variant="outline">
              <LogOut aria-hidden="true" />
              Log out
            </Button>
          </form>
        }
      />
      <nav aria-label="Admin" className="mb-8 flex gap-1">
        {PAGES.map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            aria-current={href === current ? "page" : undefined}
            className={cn(
              "rounded-full px-4 py-2 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              href === current
                ? "bg-primary-soft text-primary-soft-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {label}
          </Link>
        ))}
      </nav>
    </>
  );
}
