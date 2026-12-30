import Form from "next/form";
import Link from "next/link";
import {
  AdminVendorList,
  parseAdminVendorListParams,
  Section,
  type AdminSearchParams,
  type AdminVendorListProps,
  type DataTableColumn,
} from "@merqo/ui";
import { Badge } from "@merqo/ui/primitives";
import { requireMerqoTeam } from "@/lib/team";
import { listVendorGrants, listProducts } from "@/lib/admin";
import {
  GRANT_STATUS_LABEL,
  listVendorPage,
  loadFailed,
  vendorFilters,
  type VendorListRow,
} from "@/lib/admin-vendors";
import { FOUNDER_CAP, countFounders } from "@/lib/entitlements/store";
import { GrantForm } from "./grant-form";
import { RevokeButton } from "./revoke-button";

export const revalidate = 0;

export const metadata = { title: "Vendors" };

const COLUMNS: DataTableColumn<VendorListRow>[] = [
  {
    header: "Kits",
    cell: (v) => (
      <div className="flex flex-wrap gap-2 py-1">
        {v.kits.map((k) => (
          <Badge
            key={k.slug}
            variant="outline"
            className="gap-1.5 bg-background py-1 pl-2.5 pr-1"
          >
            <span>{k.name}</span>
            <Badge
              variant={k.status === "active" ? "success" : "muted"}
              className="border-0 px-1.5 py-0"
            >
              {GRANT_STATUS_LABEL[k.status]}
            </Badge>
            <RevokeButton email={v.name} slug={k.slug} />
          </Badge>
        ))}
      </div>
    ),
  },
];

// The shared list always links the name, and an address with no account has
// no page to open.
const VendorLink: NonNullable<
  AdminVendorListProps<VendorListRow>["LinkComponent"]
> = ({ href, children, ...props }) =>
  href ? (
    <Link href={href} {...props}>
      {children}
    </Link>
  ) : (
    <span className="flex min-h-11 items-center font-medium">{children}</span>
  );

export default async function VendorsPage({
  searchParams,
}: {
  searchParams: Promise<AdminSearchParams>;
}) {
  await requireMerqoTeam();
  const params = await searchParams;
  const products = await listProducts().catch(loadFailed);
  // With the products unread, the asked kit still has to survive the parse,
  // or "Try again" would drop it.
  const asked = typeof params.kit === "string" ? params.kit : null;
  const filters = vendorFilters(
    products ?? (asked ? [{ slug: asked, name: asked }] : []),
  );
  const state = parseAdminVendorListParams(params, { statuses: [], filters });
  const [result, founders] = await Promise.all([
    products &&
      listVendorGrants()
        .then((grants) => listVendorPage(grants, state))
        .catch(loadFailed),
    countFounders().catch(loadFailed),
  ]);

  return (
    <AdminVendorList
      state={state}
      result={result}
      statuses={[]}
      filters={filters}
      columns={COLUMNS}
      description={
        <>
          Search by email. Grant kit access and see who owns what.
          {founders !== null &&
            ` Founder slots left: ${Math.max(0, FOUNDER_CAP - founders)} of ${FOUNDER_CAP}.`}
        </>
      }
      LinkComponent={VendorLink}
      FormComponent={Form}
    >
      {params["no-account"] !== undefined && (
        <p
          role="status"
          className="mb-4 rounded-xl border bg-muted p-4 text-sm"
        >
          That email has no Merqo account yet, so it has no page. Search for it
          below.
        </p>
      )}
      {products && (
        <Section
          surface="elevated"
          title="Grant a kit"
          description="Give a vendor active access, even if they never joined the waitlist."
        >
          <GrantForm products={products} />
        </Section>
      )}
    </AdminVendorList>
  );
}
