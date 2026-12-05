import { Button, Input } from "@merqo/ui/primitives";
import {
  PRINT_JOB_STATUSES,
  type PrintJobStatus,
} from "@/lib/print-jobs-client";

export function PrintJobsFilters({
  status,
  email,
}: {
  status?: PrintJobStatus;
  email?: string;
}) {
  return (
    <form method="get" className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 text-sm">
        Status
        <select
          name="status"
          defaultValue={status ?? ""}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="">All</option>
          {PRINT_JOB_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>
      <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm sm:max-w-xs">
        Vendor email
        <Input
          name="email"
          type="search"
          defaultValue={email ?? ""}
          placeholder="vendor@business.sg"
        />
      </label>
      <Button type="submit">Filter</Button>
    </form>
  );
}
