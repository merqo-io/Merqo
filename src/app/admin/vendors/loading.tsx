import { ListSkeleton } from "@merqo/ui";
import { Skeleton } from "@merqo/ui/primitives";

export default function VendorsLoading() {
  return (
    <main
      className="mx-auto max-w-7xl space-y-10 px-5 py-8"
      role="status"
      aria-busy="true"
    >
      <span className="sr-only">Loading</span>
      <div aria-hidden className="space-y-10">
        <div>
          <Skeleton className="h-9 w-32" />
          <Skeleton className="mt-2 h-4 w-64 max-w-full" />
        </div>

        <section className="rounded-xl border bg-card p-5 shadow-sm">
          <Skeleton className="h-5 w-28" />
          <Skeleton className="mt-2 h-4 w-72 max-w-full" />
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <Skeleton className="h-11 w-full sm:max-w-xs" />
            <Skeleton className="h-11 w-40" />
            <Skeleton className="h-11 w-32" />
          </div>
        </section>

        <section>
          <Skeleton className="h-5 w-24" />
          <ListSkeleton className="mt-3" rows={3} actions />
        </section>
      </div>
    </main>
  );
}
