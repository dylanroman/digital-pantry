import { Skeleton } from "@repo/ui/skeleton";

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading pantries">
      <Skeleton className="mb-3 h-5 w-24" />
      <Skeleton className="mb-8 h-10 w-64" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-36 rounded-lg" />
        ))}
      </div>
    </div>
  );
}
