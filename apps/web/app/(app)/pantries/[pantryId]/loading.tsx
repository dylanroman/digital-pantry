import { Skeleton } from "@repo/ui/skeleton";

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading pantry">
      <Skeleton className="mb-3 h-4 w-28" />
      <Skeleton className="mb-8 h-10 w-72" />
      <div className="mb-6 grid grid-cols-3 gap-3 sm:gap-4">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-lg" />
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-52 rounded-lg" />
        ))}
      </div>
    </div>
  );
}
