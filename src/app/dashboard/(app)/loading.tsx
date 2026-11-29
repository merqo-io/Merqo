import { ListSkeleton } from "@merqo/ui";
import { Skeleton } from "@merqo/ui/primitives";

export default function DashboardLoading() {
  return (
    <div className="mx-auto max-w-7xl px-5 py-8" role="status" aria-busy="true">
      <span className="sr-only">Loading</span>
      <div aria-hidden>
        <Skeleton className="h-9 w-40" />
        <ListSkeleton className="mt-6" rows={2} media actions />
      </div>
    </div>
  );
}
