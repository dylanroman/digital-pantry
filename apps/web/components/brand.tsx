import { cn } from "@repo/ui/lib/utils";
import { Soup } from "lucide-react";

export function Brand({
  className,
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2.5 font-display text-lg font-semibold tracking-tight",
        className,
      )}
    >
      <span className="grid size-9 place-items-center rounded-md bg-primary text-primary-foreground shadow-sm">
        <Soup className="size-5" aria-hidden="true" />
      </span>
      <span className={compact ? "hidden lg:inline" : undefined}>
        Digital Pantry
      </span>
    </span>
  );
}
