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
import { classifyHealth, countHealth } from "@/lib/health";
import { onboardingFunnel } from "@/lib/funnel";
import { computeTrend, type Trend } from "@/lib/format";
import { getTenantHealth } from "@/lib/tenant-health";
import {
  AdminOverview,
  EmptyState,
  formatMoney,
  type AdminOverviewProps,
} from "@merqo/ui";
import { ATTENTION_PREVIEW, attentionItems } from "./attention-items";
import { PagedList } from "./paged-list";
import { onboardingShortcuts } from "./onboarding-funnel";
import { ProductGrid } from "./product-grid";
import { StatusBanner } from "./status-banner";
import { SupportMessageRow } from "./support-message-row";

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

function MoreSupport({ messages }: { messages: OpenSupportMessage[] }) {
  return (
    <section id="support" className="space-y-3">
      <h2 className="text-base font-semibold">More support messages</h2>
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
  pushOnlyResults: MetricsResult[];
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
  const counts = countHealth(results.map((r) => classifyHealth(r, now)));
  return (
    <div className="space-y-4">
      <StatusBanner
        reporting={counts.reporting}
        lagging={counts.lagging}
        down={counts.down}
      />
      <ProductGrid
        tiles={[
          ...products.map((product, i) => ({ product, result: results[i] })),
          ...pushOnly.map((product, i) => ({
            product,
            result: pushOnlyResults[i],
          })),
        ]}
        now={now}
      />
    </div>
  );
}

export default async function AdminOverviewPage() {
  await requireMerqoTeam();
  const [products, grants, openSupport] = await Promise.all([
    orNull("products", listLiveProducts()),
    orNull("vendor grants", listVendorGrants()),
    orNull("support messages", listOpenSupportMessages()),
  ]);
  // Push-only kits (PrintKit) get a card but stay out of the banner and totals so the counts match /admin/products.
  const pushOnly = await listPushOnlyProducts().catch(() => []);
  // Metrics run before tenant health: their fan-out of per-vendor kit calls would otherwise inflate durationMs past LAGGING_MS and flag healthy kits as lagging.
  const [results, pushOnlyResults] = await Promise.all([
    Promise.all((products ?? []).map((p) => fetchProductMetrics(p))),
    Promise.all(pushOnly.map((p) => fetchProductMetrics(p))),
  ]);
  const tenantHealth =
    products &&
    grants &&
    (await orNull(
      "tenant health",
      getTenantHealth(
        products,
        grants
          .map((g) => ({
            email: g.email,
            kits: g.kits
              .filter((k) => k.status === "active")
              .map((k) => k.slug),
          }))
          .filter((v) => v.kits.length > 0),
      ),
    ));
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

  return (
    <AdminOverview
      description="How every kit and vendor is doing right now."
      LinkComponent={Link}
      attention={
        products && grants && openSupport && tenantHealth
          ? attentionItems({
              products,
              results,
              grants,
              support: openSupport,
              tenantHealth,
            })
          : null
      }
      metrics={metrics}
      activity={{
        title: "Products",
        content: (
          <ProductPanel
            products={products}
            results={results}
            pushOnly={pushOnly}
            pushOnlyResults={pushOnlyResults}
          />
        ),
      }}
      shortcuts={[
        onboardingShortcuts(funnel, {
          grants: grants !== null,
          using: reported,
        }),
      ]}
    >
      {openSupport && openSupport.length > ATTENTION_PREVIEW && (
        <MoreSupport messages={openSupport.slice(ATTENTION_PREVIEW)} />
      )}
    </AdminOverview>
  );
}
