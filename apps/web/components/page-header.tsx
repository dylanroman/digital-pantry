import type { ReactNode } from "react";

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:flex-wrap sm:items-end">
      <div className="min-w-0 space-y-1.5 sm:grow sm:basis-64">
        {eyebrow ? (
          <div className="text-sm text-muted-foreground">{eyebrow}</div>
        ) : null}
        <h1 className="font-display text-3xl font-semibold tracking-tight break-words sm:text-4xl">
          {title}
        </h1>
        {description ? (
          <p className="text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex min-w-0 flex-wrap gap-2">{actions}</div>
      ) : null}
    </div>
  );
}
