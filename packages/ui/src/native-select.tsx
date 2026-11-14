import { ChevronDown } from "lucide-react";
import type { ComponentProps } from "react";
import { fieldClassName } from "./input";
import { cn } from "./lib/utils";

/** A styled native `<select>`: fully keyboard and screen-reader friendly. */
export function NativeSelect({
  className,
  ...props
}: ComponentProps<"select">) {
  return (
    <div className="relative">
      <select
        data-slot="native-select"
        className={cn(
          fieldClassName,
          "h-10 cursor-pointer appearance-none pr-9",
          className,
        )}
        {...props}
      />
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
      />
    </div>
  );
}
