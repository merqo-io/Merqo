import { Skeleton } from "@merqo/ui/primitives";

export default function MfaLoading() {
  return (
    <main className="flex min-h-screen items-center justify-center p-5">
      <div role="status" aria-busy="true" className="w-full max-w-md">
        <span className="sr-only">Loading</span>
        <div
          className="rounded-2xl border bg-card px-7 py-10 shadow-sm"
          aria-hidden
        >
          <Skeleton className="h-7 w-28" />
          <Skeleton className="mt-6 h-9 w-56" />
          <div className="mt-6 space-y-3">
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </div>
        </div>
      </div>
    </main>
  );
}
