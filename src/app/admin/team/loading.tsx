import { ADMIN_MAIN } from "@merqo/ui";
import { Skeleton } from "@merqo/ui/primitives";

export default function TeamLoading() {
  return (
    <main className={`${ADMIN_MAIN} space-y-8`} role="status" aria-busy="true">
      <span className="sr-only">Loading</span>
      <div aria-hidden className="space-y-8">
        <div>
          <Skeleton className="h-9 w-24" />
          <Skeleton className="mt-2 h-4 w-80 max-w-full" />
        </div>

        <section>
          <Skeleton className="h-5 w-28" />
          <Skeleton className="mt-2 h-4 w-64 max-w-full" />
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <Skeleton className="h-11 w-full sm:max-w-xs" />
            <Skeleton className="h-11 w-32" />
          </div>
        </section>

        <section>
          <Skeleton className="h-5 w-24" />
          {/* Built here because ListSkeleton only stacks: these rows must keep the member grid's shape. */}
          <ul className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <li
                key={i}
                className="flex items-center justify-between gap-3 rounded-xl border bg-secondary/30 p-3.5"
              >
                <Skeleton className="h-4 w-48 max-w-full" />
                <Skeleton className="h-6 w-16 shrink-0" />
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
