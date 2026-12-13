import { ListSkeleton, PageContainer } from "@merqo/ui";
import { Skeleton } from "@merqo/ui/primitives";

export default function DashboardLoading() {
  return (
    <PageContainer role="status" aria-busy="true">
      <span className="sr-only">Loading</span>
      <div aria-hidden>
        <Skeleton className="h-9 w-40" />
        <ListSkeleton className="mt-6" rows={2} media actions />
      </div>
    </PageContainer>
  );
}
