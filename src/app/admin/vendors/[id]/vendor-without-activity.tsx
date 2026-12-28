import Link from "next/link";
import { ArrowLeft, TriangleAlert } from "lucide-react";
import { AdminVendorStatus, PageHeader } from "@merqo/ui";
import type { AdminVendorDetail } from "@merqo/ui/admin";

function Block({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title} className="mt-8 space-y-3">
      <h2 className="flex min-h-11 items-center text-base font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * The vendor page when the activity log cannot be read. `AdminVendorPage` has
 * no failed state for that one section and would say nothing was recorded, so
 * this keeps its order around an error there and leaves every control usable.
 */
export function VendorWithoutActivity({
  vendor,
  actions,
  panels,
  activityHref,
}: {
  vendor: Omit<AdminVendorDetail, "activity">;
  actions: React.ReactNode;
  panels: { title: string; content: React.ReactNode }[];
  activityHref: string;
}) {
  return (
    <main className="mx-auto w-full max-w-5xl px-5 py-7">
      <PageHeader
        back={
          <Link
            href="/admin/vendors"
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            All vendors
          </Link>
        }
        title={vendor.name}
        className="mb-5"
      >
        <AdminVendorStatus status={vendor.status} />
      </PageHeader>
      <dl className="grid grid-cols-2 gap-4 rounded-xl border bg-card px-5 py-4 sm:grid-cols-3">
        {vendor.facts?.map((fact) => (
          <div key={fact.label} className="min-w-0">
            <dt className="text-xs text-muted-foreground">{fact.label}</dt>
            <dd className="mt-0.5 text-sm font-medium wrap-anywhere tabular-nums">
              {fact.value}
            </dd>
          </div>
        ))}
      </dl>
      <Block title="Actions">{actions}</Block>
      <Block title="Needs attention">
        {vendor.attention.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nothing needs attention.
          </p>
        ) : (
          <ul className="divide-y rounded-xl border bg-card">
            {vendor.attention.map((item) => (
              <li key={item.id} className="flex gap-3 px-5 py-3 text-sm">
                <TriangleAlert
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-destructive"
                />
                <div className="min-w-0 wrap-anywhere">
                  <p className="font-medium">{item.title}</p>
                  {item.detail && (
                    <p className="text-muted-foreground">{item.detail}</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Block>
      {panels
        .filter((panel) => panel.content)
        .map((panel) => (
          <Block key={panel.title} title={panel.title}>
            {panel.content}
          </Block>
        ))}
      <Block title="Recent activity">
        <p role="alert" className="text-sm font-medium text-destructive">
          Could not load recent activity.
        </p>
        <Link
          href={activityHref}
          className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4"
        >
          All activity
        </Link>
      </Block>
    </main>
  );
}
