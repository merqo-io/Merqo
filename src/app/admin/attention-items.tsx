import type { AdminOverviewProps } from "@merqo/ui";
import type { VendorGrant } from "@/lib/vendor-grants";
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
      (m) => ({
        id: `support-${m.id}`,
        title: m.email ?? "Unknown",
        href: m.email ? vendorHref(m.email) : undefined,
        detail: <SupportMessageRow message={m} />,
      }),
      (n) => ({
        id: "support-more",
        title: plural(n, "more support message"),
        href: "#support",
      }),
    ),
    ...results.flatMap((r, i) =>
      r.ok && r.data.pending_upgrade_requests > 0
        ? [
            {
              id: `upgrades-${products[i].slug}`,
              title: `${products[i].name} upgrades`,
              href: "/admin/requests",
              detail: `${plural(r.data.pending_upgrade_requests, "upgrade request")} waiting.`,
            },
          ]
        : [],
    ),
  ];
}
