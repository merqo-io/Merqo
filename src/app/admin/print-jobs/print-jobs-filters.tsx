import {
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@merqo/ui/primitives";
import {
  PRINT_JOB_STATUSES,
  type PrintJobStatus,
} from "@/lib/print-jobs-client";

const STATUS_LABELS: Record<PrintJobStatus, string> = {
  queued: "Queued",
  sent: "Sent",
  printed: "Printed",
  failed: "Failed",
};

export function PrintJobsFilters({
  status,
  email,
}: {
  status?: PrintJobStatus;
  email?: string;
}) {
  return (
    <form method="get" className="flex flex-wrap items-end gap-3">
      <div className="flex flex-col gap-1 text-sm">
        <Label htmlFor="print-jobs-status">Status</Label>
        <Select name="status" defaultValue={status ?? "all"}>
          <SelectTrigger id="print-jobs-status" className="w-full sm:w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All</SelectItem>
            {PRINT_JOB_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {STATUS_LABELS[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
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
