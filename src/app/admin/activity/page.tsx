import Form from "next/form";
import Link from "next/link";
import { Square, SquareCheck } from "lucide-react";
import {
  AdminActivityPage,
  adminActivityHref,
  parseAdminActivityParams,
  type AdminActivityPageProps,
} from "@merqo/ui";
import { listActivity } from "@/lib/admin-activity";
import { admin, FILTER_ACTIONS } from "@/lib/admin-manifest";
import { requireMerqoTeam } from "@/lib/team";

export const revalidate = 0;

export const metadata = { title: "Activity" };

const PATH = "/admin/activity";

// The shared page builds its own filter, pager and clear links and knows
// nothing of `views`, so these two components carry it for them.
function withViews(href: string): string {
  if (!href.startsWith(PATH)) return href;
  return `${href}${href.includes("?") ? "&" : "?"}views=show`;
}

const ShowingViewsLink: NonNullable<
  AdminActivityPageProps["LinkComponent"]
> = ({ href, ...props }) => <Link {...props} href={withViews(href)} />;

const ShowingViewsForm: NonNullable<
  AdminActivityPageProps["FormComponent"]
> = ({ children, ...props }) => (
  <Form {...props}>
    {children}
    <input type="hidden" name="views" value="show" />
  </Form>
);

export default async function AdminActivityLogPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireMerqoTeam();
  const params = await searchParams;
  const state = parseAdminActivityParams(params, admin, {
    legacyActions: FILTER_ACTIONS,
    vendorFilter: true,
  });
  const hideViews = params.views !== "show";
  const result = await listActivity(state, { hideViews });
  // Filtering for view events by name lists them, whatever the URL asks.
  const byName = state.action === "view_vendor";
  const hiding = hideViews && !byName;
  // Page one, since hiding changes how many pages there are. Turning hiding on
  // drops a filter that would override it.
  const toggled = hiding
    ? withViews(adminActivityHref(PATH, state, {}))
    : adminActivityHref(
        PATH,
        { ...state, action: byName ? null : state.action },
        {},
      );
  const Box = hiding ? SquareCheck : Square;

  return (
    <AdminActivityPage
      manifest={admin}
      legacyActions={FILTER_ACTIONS}
      state={state}
      result={result}
      vendorName={result?.vendorName}
      targetLabel="Target"
      description={
        <>
          Dates are Singapore days.
          <Link
            href={toggled}
            className="flex min-h-11 w-fit items-center gap-2 font-medium text-foreground"
          >
            <Box className="size-4" aria-hidden="true" />
            Hide view events
            <span className="sr-only">{hiding ? ", on" : ", off"}</span>
          </Link>
        </>
      }
      LinkComponent={hideViews ? Link : ShowingViewsLink}
      FormComponent={hideViews ? Form : ShowingViewsForm}
    />
  );
}
