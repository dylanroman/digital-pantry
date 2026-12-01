import { cn } from "@repo/ui/lib/utils";
import { Star } from "lucide-react";

import { ratingText } from "@/lib/recipes";

/** An average, e.g. 4.5 stars from 2 ratings. */
export function Stars({
  rating,
  className,
}: {
  rating: { average: number | null; count: number };
  className?: string;
}) {
  const { average, count } = rating;
  return (
    <span
      role="img"
      aria-label={ratingText(rating)}
      className={cn("inline-flex items-center gap-1.5 text-sm", className)}
    >
      <span className="relative inline-flex" aria-hidden="true">
        <Row className="text-border" />
        <span
          className="absolute inset-y-0 left-0 overflow-hidden"
          style={{ width: `${((average ?? 0) / 5) * 100}%` }}
        >
          <Row className="text-chart-amber" />
        </span>
      </span>
      <span aria-hidden="true" className="text-muted-foreground">
        {average === null
          ? "Not rated yet"
          : `${average.toFixed(1)} (${count})`}
      </span>
    </span>
  );
}

function Row({ className }: { className: string }) {
  return (
    <span className={cn("inline-flex", className)}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star key={star} className="size-4 shrink-0 fill-current" />
      ))}
    </span>
  );
}
