import { Skeleton } from "@merqo/ui/primitives";

export default function ProfileLoading() {
  return (
    <div
      className="mx-auto max-w-lg space-y-8 px-5 py-7 md:max-w-4xl"
      role="status"
      aria-busy="true"
    >
      <span className="sr-only">Loading</span>
      <div aria-hidden className="space-y-8">
        <header>
          <Skeleton className="h-5 w-24" />
          <Skeleton className="mt-4 h-3 w-28" />
          <Skeleton className="mt-2 h-9 w-40" />
          <Skeleton className="mt-3 h-4 w-72 max-w-full" />
        </header>
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="rounded-xl border bg-card p-5 shadow-sm">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="mt-4 h-11 w-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
