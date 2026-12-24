import { ElevatedCard, PageContainer, PageHeader } from "@merqo/ui";
import {
  requireVendorSession,
  tilesForLinks,
  addableKits,
  provisionableKits,
} from "@/lib/vendor";
import { listLiveProducts, listPushOnlyProducts } from "@/lib/products";
import { syncVendorKits } from "@/lib/vendor-sync";
import { KITS } from "@/lib/kits";
import { computeVendorSavings } from "@/lib/savings";
import { SavingsSummary } from "./savings-summary";
import {
  fetchVendorMetrics,
  type VendorMetricsResult,
} from "@/lib/vendor-metrics-client";
import { VendorKitCard } from "./vendor-kit-card";
import { PlanOrdersSection } from "./plan-orders-section";
import { KitDiscoveryCard } from "@/components/dashboard/kit-discovery-card";
import { ActivateKitsButton } from "@/components/dashboard/activate-kits-button";
import { KitCardCta } from "@/components/dashboard/kit-card-cta";

export const revalidate = 0;

export const metadata = { title: "Kits" };

/** Best-effort: a registry read failure degrades to "nothing is provisionable" instead of crashing the page. */
async function loadLiveProducts() {
  try {
    return await listLiveProducts();
  } catch (err) {
    console.error(
      "listLiveProducts failed; treating no kits as provisionable",
      err,
    );
    return [];
  }
}

/** Best-effort: a failed read only costs the push-only kits' tiles. */
async function loadPushOnlyProducts() {
  try {
    return await listPushOnlyProducts();
  } catch (err) {
    console.error("listPushOnlyProducts failed; hiding their tiles", err);
    return [];
  }
}

export default async function DashboardPage() {
  const { user, links: initialLinks } = await requireVendorSession();
  // Re-sync on every load (throttled in syncVendorKits) so a kit joined
  // directly on its own site shows up here without a full logout/login —
  // sync otherwise only runs from /post-login.
  const links = user.email ? await syncVendorKits(user.email) : initialLinks;
  const { active, pending, needsSetup } = tilesForLinks(links);
  const savings = computeVendorSavings(links);
  const savingsBySlug = new Map(savings.perKit.map((s) => [s.slug, s]));
  const [liveProducts, pushOnlyProducts] = await Promise.all([
    loadLiveProducts(),
    loadPushOnlyProducts(),
  ]);
  const registryBySlug = new Map(liveProducts.map((r) => [r.slug, r]));
  const email = user.email;
  const metricsSources = email
    ? [
        ...active.map(
          (t) =>
            registryBySlug.get(t.slug) ?? {
              slug: t.slug,
              app_url: null,
              metrics_secret: null,
            },
        ),
        ...pushOnlyProducts,
      ]
    : [];
  const metricsByTile = new Map<string, VendorMetricsResult>(
    await Promise.all(
      metricsSources.map(
        async (row) =>
          [row.slug, await fetchVendorMetrics(row, email!)] as const,
      ),
    ),
  );
  // Push-only kits never get a vendor_links row, so the kit's own stats are the
  // only evidence that this vendor uses it.
  const { active: pushOnlyTiles } = tilesForLinks(
    pushOnlyProducts
      .filter((p) => {
        const result = metricsByTile.get(p.slug);
        return result?.ok && result.data.metrics.length > 0;
      })
      .map((p) => ({ product_slug: p.slug, status: "active" as const })),
  );
  const connectedCount = active.length + pushOnlyTiles.length;

  // "Ready to add" shows a card for every kit the vendor doesn't already have
  // (addableKits). provisionableSlugs narrows which of those get the
  // ActivateKitsButton; the rest link to the waitlist (early-access kits) or the
  // kit's own login (see kitCardAction).
  const readyToAdd = addableKits([
    ...links,
    ...pushOnlyTiles.map((t) => ({ product_slug: t.slug })),
  ]);
  const provisionableSlugs = new Set(
    provisionableKits(
      links,
      new Set(
        liveProducts.filter((p) => p.provision_secret).map((p) => p.slug),
      ),
    ).map((k) => k.slug),
  );
  // The dashboard is open to every signed-in user; someone who hasn't joined
  // any kit yet gets a "pick a kit" surface instead of the overview.
  const hasNoKits =
    connectedCount === 0 && pending.length === 0 && needsSetup.length === 0;

  // eslint-disable-next-line react-hooks/purity -- one stable now for every freshness label
  const now = Date.now();

  return (
    <PageContainer>
      <div data-tour="dashboard-welcome">
        <PageHeader
          eyebrow="Your business"
          title={hasNoKits ? "Pick a kit to get started" : "Your kits"}
          className="mb-0"
          action={
            hasNoKits && provisionableSlugs.size > 0 ? (
              <ActivateKitsButton
                slugs={[...provisionableSlugs]}
                label="Activate all my kits"
              />
            ) : undefined
          }
        >
          {hasNoKits
            ? "Add a kit below and it shows up here."
            : `${connectedCount} of ${KITS.length} kits connected.`}
        </PageHeader>
      </div>

      {(pending.length > 0 || needsSetup.length > 0) && (
        <section className="mt-6 space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Needs your attention · {pending.length + needsSetup.length}
          </h2>
          {pending.map((t) => (
            <ElevatedCard
              key={t.slug}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-primary/50 px-4 py-3 text-sm"
            >
              <div className="min-w-0">
                <span className="font-medium">{t.name}</span>
                <p className="text-xs text-muted-foreground">
                  Requested, we&apos;ll email you when it opens.
                </p>
              </div>
            </ElevatedCard>
          ))}
          {needsSetup.map((t) => (
            <ElevatedCard
              key={t.slug}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-primary/50 px-4 py-3 text-sm"
            >
              <div className="min-w-0">
                <span className="font-medium">{t.name}</span>
                <p className="text-xs text-muted-foreground">
                  One step left to activate.
                </p>
              </div>
              {t.href && (
                <a
                  href={`${t.href}/dashboard/config`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-foreground hover:underline"
                >
                  Finish setup
                </a>
              )}
            </ElevatedCard>
          ))}
        </section>
      )}

      {active.length > 0 && <SavingsSummary totals={savings} />}

      <section
        data-tour="kit-cards"
        className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2"
      >
        {active.map((t) => (
          <VendorKitCard
            key={t.slug}
            tile={t}
            savings={savingsBySlug.get(t.slug)}
            metrics={metricsByTile.get(t.slug) ?? { ok: false, slug: t.slug }}
            now={now}
          />
        ))}
        {pushOnlyTiles.map((t) => (
          <VendorKitCard
            key={t.slug}
            tile={t}
            metrics={metricsByTile.get(t.slug)!}
            now={now}
            hasOwnPlan={false}
          />
        ))}
      </section>

      <section className="mt-10 border-t pt-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Explore more kits
        </p>
        <h2 className="mt-1 font-display text-lg font-bold tracking-tight">
          Complete your toolkit
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Each kit stands on its own. Use the ones you need.
        </p>

        {readyToAdd.length > 0 && (
          <div className="mt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Ready to add
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {readyToAdd.map((kit) => (
                <KitDiscoveryCard
                  key={kit.slug}
                  kit={kit}
                  cta={
                    <KitCardCta
                      kit={kit}
                      provisionable={provisionableSlugs.has(kit.slug)}
                    />
                  }
                />
              ))}
            </div>
          </div>
        )}
      </section>

      <PlanOrdersSection vendorId={user.id} />
    </PageContainer>
  );
}
