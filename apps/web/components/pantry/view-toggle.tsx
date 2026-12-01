import { cn } from "@repo/ui/lib/utils";
import { LayoutGrid, List } from "lucide-react";

import type { PantryView } from "@/lib/preferences/preferences";

const OPTIONS = [
  { value: "grid", label: "Grid", icon: LayoutGrid },
  { value: "list", label: "List", icon: List },
] as const;

export function ViewToggle({
  view,
  onChange,
}: {
  view: PantryView;
  onChange: (view: PantryView) => void;
}) {
  return (
    <div
      role="group"
      aria-label="View"
      className="flex h-10 rounded-md border border-input bg-card p-1 shadow-xs"
    >
      {OPTIONS.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          aria-pressed={view === value}
          aria-label={`${label} view`}
          title={`${label} view`}
          onClick={() => onChange(value)}
          className={cn(
            "flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-sm px-2.5 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            view === value
              ? "bg-primary-soft text-primary-soft-foreground"
              : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          <Icon className="size-4" aria-hidden="true" />
          {/* Room for the words only where it fills half the row. */}
          <span className="sm:hidden">{label}</span>
        </button>
      ))}
    </div>
  );
}
