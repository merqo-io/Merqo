import type { AdminOverviewProps } from "@merqo/ui";
import { findVendorGrant, type VendorGrant } from "@/lib/vendor-grants";
import type { OpenSupportMessage } from "@/lib/support";
import type { TenantHealthRow } from "@/lib/tenant-health";
import type { MetricsResult } from "@/lib/metrics-client";
import type { RegistryRow } from "@/lib/products";
import { SupportMessageRow } from "./support-message-row";

type Item = NonNullable<AdminOverviewProps["attention"]>[number];

/** Rows of each sort the overview lists before it points at the full list. */
export const ATTENTION_PREVIEW = 5;

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

const vendorHref = (email: string) =>
  `/admin/vendors/${encodeURIComponent(email)}`;

function preview<T>(
  rows: T[],
  toItem: (row: T) => Item,
  rest: (n: number) => Item,
): Item[] {
  const items = rows.slice(0, ATTENTION_PREVIEW).map(toItem);
  const hidden = rows.length - items.length;
  return hidden > 0 ? [...items, rest(hidden)] : items;
}

function flaggedItem(
  row: TenantHealthRow,
  kitName: (slug: string) => string,
): Item {
  const reasons = row.perKit.flatMap((k) => {
    if (k.incidentCount > 0)
      return [`${plural(k.incidentCount, "incident")} in ${kitName(k.slug)}.`];
    if (k.status === "stuck") return [`Stuck in ${kitName(k.slug)}.`];
    if (k.status === "attention")
      return [`Needs attention in ${kitName(k.slug)}.`];
    return [];
  });
  return {
    id: `health-${row.email}`,
    title: row.email,
    href: vendorHref(row.email),
    detail: reasons.join(" "),
  };
}

export function attentionItems({
  products,
  results,
  grants,
  support,
  tenantHealth,
}: {
  products: RegistryRow[];
  results: MetricsResult[];
  grants: VendorGrant[];
  support: OpenSupportMessage[];
  tenantHealth: TenantHealthRow[];
}): Item[] {
  const names = new Map(products.map((p) => [p.slug, p.name]));
  const flagged = tenantHealth.filter((r) => r.worst === "attention");
  // A vendor whose every check failed may be in trouble, so it is not all clear.
  const unchecked = tenantHealth.filter((r) => r.worst === "unknown").length;
  const waitlisted = grants
    .map((g) => ({
      email: g.email,
      kits: g.kits.filter((k) => k.status === "waitlist"),
    }))
    .filter((v) => v.kits.length > 0);

  return [
    ...preview(
      flagged,
      (row) => flaggedItem(row, (slug) => names.get(slug) ?? slug),
      (n) => ({
        id: "health-more",
        title: `${plural(n, "more vendor")} with incidents or stuck work`,
        href: "/admin/products",
      }),
    ),
    ...(unchecked > 0
      ? [
          {
            id: "health-unchecked",
            title: `Could not check ${plural(unchecked, "vendor")}`,
            href: "/admin/products",
          },
        ]
      : []),
    ...preview(
      waitlisted,
      (v) => ({
        id: `waitlist-${v.email}`,
        title: v.email,
        href: vendorHref(v.email),
        detail: `Waitlisted for ${v.kits.map((k) => k.name ?? k.slug).join(", ")}.`,
      }),
      (n) => ({
        id: "waitlist-more",
        title: plural(n, "more waitlisted vendor"),
        href: "/admin/vendors",
      }),
    ),
    ...preview(
      support,
      (m) => {
        // The vendor page is not found for a sender without a grant.
        const grant = m.email ? findVendorGrant(grants, m.email) : null;
        return {
          id: `support-${m.id}`,
          title: m.email ?? "Unknown",
          href: grant ? vendorHref(grant.email) : undefined,
          detail: <SupportMessageRow message={m} />,
        };
      },
      (n) => ({
        id: "support-more",
        title: plural(n, "more support message"),
        href: "#support",
      }),
    ),
    ...results.flatMap((r, i): Item[] => {
      const { slug, name } = products[i];
      const row = { id: `upgrades-${slug}`, href: "/admin/requests" };
      if (!r.ok) {
        return [
          { ...row, title: `${name}: upgrade requests could not be loaded` },
        ];
      }
      const waiting = r.data.pending_upgrade_requests;
      if (waiting === 0) return [];
      return [
        {
          ...row,
          title: `${name} upgrades`,
          detail: `${plural(waiting, "upgrade request")} waiting.`,
        },
      ];
    }),
  ];
}
