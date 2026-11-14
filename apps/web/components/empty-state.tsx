import type { ReactNode } from "react";

type EmptyStateProps = {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
};

export function EmptyState({
  icon,
  title,
  description,
  action,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center rounded-lg border border-dashed border-input bg-card/60 px-6 py-14 text-center">
      <span className="mb-4 grid size-14 place-items-center rounded-full bg-primary-soft text-primary-soft-foreground [&_svg]:size-7">
        {icon}
      </span>
      <h2 className="font-display text-xl font-semibold">{title}</h2>
      <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">
        {description}
      </p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
