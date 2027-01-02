import Link from "next/link";
import { requireMerqoTeam } from "@/lib/team";
import {
  listLiveProducts,
  listPushOnlyProducts,
  type RegistryRow,
} from "@/lib/products";
import { listVendorGrants } from "@/lib/admin";
import {
  listOpenSupportMessages,
  type OpenSupportMessage,
} from "@/lib/support";
import { fetchProductMetrics, type MetricsResult } from "@/lib/metrics-client";
import { summarizeOverview, type OverviewTotals } from "@/lib/overview";
import { classifyHealth, countHealth, type HealthStatus } from "@/lib/health";
import { onboardingFunnel } from "@/lib/funnel";
import { computeTrend, type Trend } from "@/lib/format";
import { getTenantHealth, type TenantHealthRow } from "@/lib/tenant-health";
import type { VendorGrant } from "@/lib/vendor-grants";
import {
  AdminOverview,
  EmptyState,
  formatMoney,
  type AdminOverviewProps,
} from "@merqo/ui";
import { planOrdersEnabled } from "@/lib/plan-orders/flag";
import { listClaimedOrders } from "@/lib/plan-orders/claim-store";
import type { PlanOrder } from "@/lib/plan-orders/store";
import { ATTENTION_PREVIEW, attentionItems } from "../attention-items";
import { PagedList } from "../paged-list";
import { onboardingShortcuts } from "../onboarding-funnel";
import { ProductGrid } from "../product-grid";
import { StatusBanner } from "../status-banner";
import { SupportMessageRow } from "../support-message-row";

export const revalidate = 0;

export const metadata = { title: "Overview" };

/** `null` marks a failed read, so it is never shown as an empty or zero result. */
function orNull<T>(what: string, read: Promise<T>): Promise<T | null> {
  return read.catch((err: unknown) => {
    console.error(
      `admin overview: ${what} read failed`,
      err instanceof Error ? err.message : "unknown",
    );
    return null;
  });
}

function trendWords({ direction, pct }: Trend) {
  if (pct === null) return "No orders in the 7 days before";
  if (direction === "flat") return "Same as the 7 days before";
  return `${direction === "up" ? "Up" : "Down"} ${pct}% on the 7 days before`;
}

function keyNumbers(
  totals: OverviewTotals,
): NonNullable<AdminOverviewProps["metrics"]> {
  return [
    {
      label: "Revenue",
      value: formatMoney(totals.revenue_cents_all),
      detail: "All time",
    },
    {
      label: "GMV, 30 days",
      value: formatMoney(totals.gmv_cents_30d),
      detail: "Last 30 days",
    },
    {
      label: "Active vendors",
      value: String(totals.active_vendors),
      detail: "Now, summed across kits",
    },
    {
      label: "Orders, 7 days",
      value: String(totals.orders_7d),
      detail: trendWords(computeTrend(totals.orders_7d, totals.orders_prev_7d)),
    },
  ];
}

function SupportList({
  title,
  messages,
}: {
  title: string;
  messages: OpenSupportMessage[];
}) {
  return (
    <section id="support" className="space-y-3">
      <h2 className="text-base font-semibold">{title}</h2>
      <PagedList
        className="divide-y rounded-xl border bg-card"
        pageSize={ATTENTION_PREVIEW}
      >
        {messages.map((m) => (
          <li key={m.id} className="px-4 py-3 text-sm">
            <p className="font-semibold wrap-anywhere">
              {m.email ?? "Unknown"}
            </p>
            <p className="text-muted-foreground">
              <SupportMessageRow message={m} />
            </p>
          </li>
        ))}
      </PagedList>
    </section>
  );
}

function ProductPanel({
  products,
  results,
  pushOnly,
  pushOnlyResults,
}: {
  products: RegistryRow[] | null;
  results: MetricsResult[];
  pushOnly: RegistryRow[];
  pushOnlyResults: (MetricsResult | null)[];
}) {
  if (!products) {
    return <EmptyState role="alert" title="Could not load the products." />;
  }
  if (products.length === 0) {
    return (
      <EmptyState
        size="compact"
        title="No products yet. Kits show up here once they are added."
      />
    );
  }
  // eslint-disable-next-line react-hooks/purity -- the wall clock is read once per request on purpose
  const now = Date.now();
  const statuses = results.map((r) => classifyHealth(r, now));
  const counts = countHealth(statuses);
  const extra = pushOnly.map((product, i) => {
    const result = pushOnlyResults[i];
    return {
      product,
      result,
      status: result && classifyHealth(result, now),
    };
  });
  const extraNames = (status: HealthStatus | null) =>
    extra.filter((k) => k.status === status).map((k) => k.product.name);
  return (
    <div className="space-y-4">
      <StatusBanner
        reporting={counts.reporting}
        lagging={counts.lagging}
        down={counts.down}
        unavailable={[
          ...products
            .filter((_, i) => statuses[i] === "down")
            .map((product) => product.name),
          ...extraNames("down"),
        ]}
        pushOnlyLagging={extraNames("lagging")}
        notConnected={extraNames(null)}
      />
      <ProductGrid
        tiles={[
          ...products.map((product, i) => ({ product, result: results[i] })),
          ...extra,
        ]}
        now={now}
      />
    </div>
  );
}

async function readTenantHealth(
  products: RegistryRow[] | null,
  grants: VendorGrant[] | null,
) {
  if (!products || !grants) return null;
  const vendors = grants
    .map((g) => ({
      email: g.email,
      kits: g.kits.filter((k) => k.status === "active").map((k) => k.slug),
    }))
    .filter((v) => v.kits.length > 0);
  return orNull("tenant health", getTenantHealth(products, vendors));
}

/** `null` when any source failed: a partial list would read as the whole one. */
async function readAttention({
  claimedOrders,
  products,
  grants,
  support,
  tenantHealth,
  results,
}: {
  claimedOrders: PlanOrder[] | null;
  products: RegistryRow[] | null;
  grants: VendorGrant[] | null;
  support: OpenSupportMessage[] | null;
  tenantHealth: TenantHealthRow[] | null;
  results: MetricsResult[];
}) {
  if (!products || !grants || !support || !tenantHealth) return null;
  return attentionItems({
    claimedOrders,
    products,
    results,
    grants,
    support,
    tenantHealth,
  });
}

export default async function AdminOverviewPage() {
  await requireMerqoTeam();
  const [products, grants, openSupport] = await Promise.all([
    orNull("products", listLiveProducts()),
    orNull("vendor grants", listVendorGrants()),
    orNull("support messages", listOpenSupportMessages()),
  ]);
  // Push-only kits (PrintKit) get a card but stay out of the counts and totals so they match /admin/products.
  const pushOnlyRead = await orNull(
    "push-only registry",
    listPushOnlyProducts(),
  );
  const pushOnly = pushOnlyRead ?? [];
  // Metrics run before tenant health: their fan-out of per-vendor kit calls would otherwise inflate durationMs past LAGGING_MS and flag healthy kits as lagging.
  const [results, pushOnlyResults] = await Promise.all([
    Promise.all((products ?? []).map((p) => fetchProductMetrics(p))),
    // Without a metrics URL a push-only kit was never connected, which is not an outage. A live kit without one is misconfigured and stays down.
    Promise.all(
      pushOnly.map((p) => (p.metrics_url ? fetchProductMetrics(p) : null)),
    ),
  ]);
  const tenantHealth = await readTenantHealth(products, grants);
  const claimedOrders = planOrdersEnabled()
    ? await orNull("plan orders", listClaimedOrders())
    : [];
  const totals = summarizeOverview(results);

  const reported =
    products !== null &&
    (products.length === 0 || totals.products_reporting > 0);
  const funnel = onboardingFunnel(
    (grants ?? []).flatMap((g) => g.kits),
    totals.active_vendors,
  );

  // No kits means no totals to report; an outage means they cannot be known.
  let metrics: AdminOverviewProps["metrics"] = null;
  if (reported) metrics = products.length === 0 ? [] : keyNumbers(totals);

  const attention = await readAttention({
    claimedOrders,
    products,
    results,
    grants,
    support: openSupport,
    tenantHealth,
  });
  // With no attention list, the section below is the only place to resolve from.
  const listed = attention ? ATTENTION_PREVIEW : 0;

  return (
    <AdminOverview
      description="How every kit and vendor is doing right now."
      LinkComponent={Link}
      attention={attention}
      metrics={metrics}
      activity={{
        title: "Products",
        content: (
          <div className="space-y-4">
            {pushOnlyRead === null && (
              <p role="alert" className="text-sm font-medium text-destructive">
                Some kits could not be loaded.
              </p>
            )}
            <ProductPanel
              products={products}
              results={results}
              pushOnly={pushOnly}
              pushOnlyResults={pushOnlyResults}
            />
          </div>
        ),
      }}
      shortcuts={[
        onboardingShortcuts(funnel, {
          grants: grants !== null,
          using: reported,
        }),
      ]}
    >
      {openSupport && openSupport.length > listed && (
        <SupportList
          title={attention ? "More support messages" : "Open support messages"}
          messages={openSupport.slice(listed)}
        />
      )}
    </AdminOverview>
  );
}
