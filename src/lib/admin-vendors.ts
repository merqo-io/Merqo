import type { AdminListFilter, AdminVendorListState } from "@merqo/ui/admin";
import { ADMIN_PAGE_SIZE, sliceAdminPage } from "@merqo/ui/admin";
import { unstable_rethrow } from "next/navigation";
import { vendorIdsByEmail } from "@/lib/admin";
import {
  filterVendorGrants,
  type GrantStatus,
  type ProductOption,
  type VendorGrant,
} from "@/lib/vendor-grants";

/** Every state a kit grant can be in, in the words staff read. */
export const GRANT_STATUS_LABEL: Record<GrantStatus, string> = {
  active: "Active",
  waitlist: "Waitlist",
  needs_setup: "Needs setup",
};

/** The list's filter rows. `status` is reserved by the shared parser, so the
 *  grant status travels as `access`. */
export function vendorFilters(products: ProductOption[]): AdminListFilter[] {
  return [
    {
      name: "access",
      label: "Status",
      options: Object.entries(GRANT_STATUS_LABEL).map(([value, label]) => ({
        value,
        label,
      })),
    },
    {
      name: "kit",
      label: "Kit",
      options: products.map((p) => ({ value: p.slug, label: p.name })),
    },
  ];
}

export type VendorListRow = {
  id: string;
  name: string;
  /** Empty for an address with no account, which has no page. */
  href: string;
  kits: VendorGrant["kits"];
};

/**
 * One page of the vendor list. Account ids are looked up for that page only,
 * because the lookup walks the auth directory until it has found them all.
 */
export async function listVendorPage(
  grants: VendorGrant[],
  state: AdminVendorListState,
): Promise<{ rows: VendorListRow[]; total: number }> {
  const matching = filterVendorGrants(grants, {
    query: state.q,
    status: state.filters.access as GrantStatus | undefined,
    slug: state.filters.kit,
  });
  const { rows, total } = sliceAdminPage(matching, state.page, ADMIN_PAGE_SIZE);
  const ids = await vendorIdsByEmail(rows.map((g) => g.email));
  return {
    total,
    rows: rows.map(({ email, kits }) => {
      const id = ids[email.toLowerCase()];
      return {
        id: email,
        name: email,
        href: id ? `/admin/vendors/${id}` : "",
        kits,
      };
    }),
  };
}

/** For a page template's failed state: logs the error and hands back `null`. */
export function loadFailed(error: unknown): null {
  unstable_rethrow(error);
  console.error("admin vendors read failed", error);
  return null;
}
