import { ListSkeleton, StatTileSkeleton } from "@merqo/ui";
import { Skeleton } from "@merqo/ui/primitives";
import { ADMIN_WIDTH } from "./page-width";

/** For any staff page without a skeleton of its own, so it names none. */
export default function AdminLoading() {
  return (
    <main className={`${ADMIN_WIDTH} px-5 py-8`} role="status" aria-busy="true">
      <span className="sr-only">Loading</span>
      <div aria-hidden>
        <Skeleton className="h-9 w-40" />
        <Skeleton className="mt-2 h-4 w-56" />

        <section className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <StatTileSkeleton key={i} />
          ))}
        </section>

        <Skeleton className="mt-10 h-6 w-28" />
        <ListSkeleton className="mt-4" rows={2} actions />
      </div>
    </main>
  );
}
