import type { ComponentProps } from "react";
import { fieldClassName } from "./input";
import { cn } from "./lib/utils";

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(fieldClassName, "min-h-20 resize-y py-2.5", className)}
      {...props}
    />
  );
}
