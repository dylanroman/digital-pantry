import { Skeleton } from "@repo/ui/skeleton";

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading recipes">
      <Skeleton className="mb-3 h-10 w-48" />
      <Skeleton className="mb-8 h-10 w-full max-w-xl" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 9 }, (_, i) => (
          <Skeleton key={i} className="h-40 rounded-lg" />
        ))}
      </div>
    </div>
  );
}
