import { cn } from "@repo/ui/lib/utils";
import { PackageOpen, ShoppingBasket, Users } from "lucide-react";
import type { ComponentType, SVGProps } from "react";

export type FoodFilter = "all" | "low-stock" | "usda" | "custom";

type SummaryCardsProps = {
  total: number;
  lowStock: number;
  members: number;
  activeFilter: FoodFilter;
  onSelectFilter: (filter: FoodFilter) => void;
  onShowMembers: () => void;
};

export function SummaryCards({
  total,
  lowStock,
  members,
  activeFilter,
  onSelectFilter,
  onShowMembers,
}: SummaryCardsProps) {
  return (
    <section
      aria-label="Pantry summary"
      className="grid grid-cols-3 gap-3 sm:gap-4"
    >
      <SummaryCard
        label="Foods"
        value={total}
        note="In this pantry"
        icon={ShoppingBasket}
        tone="primary"
        pressed={activeFilter === "all"}
        onClick={() => onSelectFilter("all")}
      />
      <SummaryCard
        label="Low stock"
        value={lowStock}
        note="1 or fewer left"
        icon={PackageOpen}
        tone="clay"
        pressed={activeFilter === "low-stock"}
        onClick={() =>
          onSelectFilter(activeFilter === "low-stock" ? "all" : "low-stock")
        }
      />
      <SummaryCard
        label="Members"
        value={members}
        note="Sharing this pantry"
        icon={Users}
        tone="warning"
        onClick={onShowMembers}
      />
    </section>
  );
}

const TONES = {
  primary: "bg-primary-soft text-primary-soft-foreground",
  clay: "bg-clay-soft text-clay-soft-foreground",
  warning: "bg-warning-soft text-warning-soft-foreground",
} as const;

type SummaryCardProps = {
  label: string;
  value: number;
  note: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  tone: keyof typeof TONES;
  pressed?: boolean;
  onClick: () => void;
};

function SummaryCard({
  label,
  value,
  note,
  icon: Icon,
  tone,
  pressed,
  onClick,
}: SummaryCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      className={cn(
        "flex cursor-pointer flex-col gap-2 rounded-lg border bg-card p-3 text-left shadow-card transition-colors outline-none hover:border-ring/50 focus-visible:ring-3 focus-visible:ring-ring/50 sm:flex-row sm:items-center sm:gap-4 sm:p-5",
        pressed ? "border-ring ring-1 ring-ring/40" : "border-border",
      )}
    >
      <span
        className={cn(
          "hidden size-11 shrink-0 place-items-center rounded-md sm:grid",
          TONES[tone],
        )}
      >
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block text-xs font-medium text-muted-foreground sm:text-sm">
          {label}
        </span>
        <span className="block font-display text-2xl font-semibold tabular-nums sm:text-3xl">
          {value}
        </span>
        <span className="hidden text-xs text-muted-foreground sm:block">
          {note}
        </span>
      </span>
    </button>
  );
}
