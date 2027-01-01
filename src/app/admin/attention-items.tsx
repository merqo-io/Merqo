import { formatMoney, type AdminOverviewProps } from "@merqo/ui";
import { vendorIdsByEmail } from "@/lib/admin";
import type { VendorGrant } from "@/lib/vendor-grants";
import type { OpenSupportMessage } from "@/lib/support";
import type { TenantHealthRow } from "@/lib/tenant-health";
import type { MetricsResult } from "@/lib/metrics-client";
import type { RegistryRow } from "@/lib/products";
import { vendorEmail, type PlanOrder } from "@/lib/plan-orders/store";
import { planLabel } from "./plan-orders/order-label";
import { SupportMessageRow } from "./support-message-row";

type Item = NonNullable<AdminOverviewProps["attention"]>[number];

/** Rows of each sort the overview lists before it points at the full list. */
export const ATTENTION_PREVIEW = 5;

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

/** Vendor pages are addressed by account id; `undefined` means no account. */
async function vendorLinks(emails: string[]) {
  // The lookup only adds links, so the items still show when it fails.
  const ids = await vendorIdsByEmail(emails).catch(
    (err: unknown): Record<string, string> => {
      console.error(
        "admin overview: vendor id lookup failed",
        err instanceof Error ? err.message : "unknown",
      );
      return {};
    },
  );
  return (email: string) => {
    const id = ids[email.toLowerCase()];
    return id ? `/admin/vendors/${id}` : undefined;
  };
}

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
  vendorHref: (email: string) => string | undefined,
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

/** `null` marks a failed read, which is said rather than shown as none. */
async function claimedItems(orders: PlanOrder[] | null): Promise<Item[]> {
  const href = "/admin/plan-orders";
  if (!orders) {
    return [
      {
        id: "plan-orders-unread",
        title: "Plan orders could not be loaded",
        href,
      },
    ];
  }
  // Only the rows that are listed need an address.
  const rows = await Promise.all(
    orders.map(async (order, i) => ({
      order,
      email:
        i < ATTENTION_PREVIEW
          ? await vendorEmail(order.vendorId).catch((err: unknown) => {
              console.error(
                "admin overview: plan order vendor read failed",
                err instanceof Error ? err.message : "unknown",
              );
              return null;
            })
          : null,
    })),
  );
  return preview(
    rows,
    ({ order, email }) => ({
      id: `plan-order-${order.id}`,
      title: email ?? "Unknown",
      href,
      detail: `${planLabel(order.planSlug)}, ${formatMoney(order.amountCents)}, marked as paid.`,
    }),
    (n) => ({
      id: "plan-orders-more",
      title: plural(n, "more plan payment"),
      href,
    }),
  );
}

export async function attentionItems({
  claimedOrders,
  products,
  results,
  grants,
  support,
  tenantHealth,
}: {
  claimedOrders: PlanOrder[] | null;
  products: RegistryRow[];
  results: MetricsResult[];
  grants: VendorGrant[];
  support: OpenSupportMessage[];
  tenantHealth: TenantHealthRow[];
}): Promise<Item[]> {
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
  // One lookup for every address below, not one per row.
  const vendorHref = await vendorLinks([
    ...flagged.map((r) => r.email),
    ...waitlisted.map((v) => v.email),
    ...support.flatMap((m) => m.email ?? []),
  ]);

  return [
    ...(await claimedItems(claimedOrders)),
    ...preview(
      flagged,
      (row) => flaggedItem(row, (slug) => names.get(slug) ?? slug, vendorHref),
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
