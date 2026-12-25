import { Suspense, use } from "react";
import { PageContainer, PageHeader } from "@merqo/ui";
import {
  requireVendorSession,
  tilesForLinks,
  addableKits,
  provisionableKits,
  type KitTile,
} from "@/lib/vendor";
import { listLiveProducts, listPushOnlyProducts } from "@/lib/products";
import { syncVendorKits } from "@/lib/vendor-sync";
import { computeVendorSavings } from "@/lib/savings";
import { SavingsSummary } from "./savings-summary";
import {
  fetchVendorMetrics,
  type VendorMetricsResult,
} from "@/lib/vendor-metrics-client";
import { VendorKitCard } from "./vendor-kit-card";
import { PlanOrdersSection } from "./plan-orders-section";
import {
  HeadlineSkeleton,
  ListsSkeleton,
  OverviewHeadline,
  OverviewLists,
} from "./overview";
import { KitDiscoveryCard } from "@/components/dashboard/kit-discovery-card";
import { ActivateKitsButton } from "@/components/dashboard/activate-kits-button";
import { KitCardCta } from "@/components/dashboard/kit-card-cta";

export const revalidate = 0;

export const metadata = { title: "Overview" };

// Kits cold-start in 2.2 to 2.5 s, and the page streams around them.
const METRICS_TIMEOUT_MS = 5000;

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
  // With no kit of their own the page waits on the push-only kits, so briefly.
  const linked = active.length + pending.length + needsSetup.length > 0;
  const fetchOptions = linked ? { timeoutMs: METRICS_TIMEOUT_MS } : {};
  // One request per kit, shared by the overview and the cards.
  const fetches = new Map<string, Promise<VendorMetricsResult>>(
    email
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
        ].map((row) => [row.slug, fetchVendorMetrics(row, email, fetchOptions)])
      : [],
  );
  const metricsFor = (slug: string) =>
    fetches.get(slug) ?? Promise.resolve({ ok: false as const, slug });
  const results = Promise.all(
    [...fetches].map(async ([slug, result]) => [slug, await result] as const),
  ).then((entries) => new Map(entries));
  // Push-only kits never get a vendor_links row, so the kit's own stats are the
  // only evidence that this vendor uses it.
  const pushOnly = Promise.all(
    pushOnlyProducts.map(async (p) => {
      const result = await metricsFor(p.slug);
      return result.ok && result.data.metrics.length > 0 ? p.slug : null;
    }),
  ).then(
    (slugs) =>
      tilesForLinks(
        slugs
          .filter((slug) => slug !== null)
          .map((slug) => ({ product_slug: slug, status: "active" as const })),
      ).active,
  );
  // The dashboard is open to every signed-in user; someone who hasn't joined
  // any kit yet gets a "pick a kit" surface instead of the overview. Only that
  // case has to wait for the push-only kits.
  const hasNoKits =
    active.length === 0 &&
    pending.length === 0 &&
    needsSetup.length === 0 &&
    (await pushOnly).length === 0;

  // provisionableSlugs narrows which addable kits get the ActivateKitsButton;
  // the rest link to the waitlist (early-access kits) or the kit's own login.
  const provisionableSlugs = new Set(
    provisionableKits(
      links,
      new Set(
        liveProducts.filter((p) => p.provision_secret).map((p) => p.slug),
      ),
    ).map((k) => k.slug),
  );

  // eslint-disable-next-line react-hooks/purity -- one stable now for every freshness label
  const now = Date.now();

  const pushOnlyProps = { links, pushOnly, provisionableSlugs };

  return (
    <PageContainer>
      <div data-tour="dashboard-welcome">
        {hasNoKits ? (
          <PageHeader
            eyebrow="Your business"
            title="Pick a kit to get started"
            className="mb-0"
            action={
              provisionableSlugs.size > 0 ? (
                <ActivateKitsButton
                  slugs={[...provisionableSlugs]}
                  label="Activate all my kits"
                />
              ) : undefined
            }
          >
            Add a kit below and it shows up here.
          </PageHeader>
        ) : (
          <Suspense fallback={<HeadlineSkeleton />}>
            <OverviewHeadline active={active} results={results} />
          </Suspense>
        )}
      </div>

      {!hasNoKits && (
        <Suspense fallback={<ListsSkeleton />}>
          <OverviewLists
            active={active}
            pending={pending}
            needsSetup={needsSetup}
            results={results}
            now={now}
          />
        </Suspense>
      )}

      <section data-tour="kit-cards" className="mt-8">
        {active.length > 0 && (
          <>
            <KitsHeading />
            <SavingsSummary totals={savings} />
          </>
        )}
        <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {active.map((t) => (
            <VendorKitCard
              key={t.slug}
              tile={t}
              savings={savingsBySlug.get(t.slug)}
              metrics={metricsFor(t.slug)}
              now={now}
            />
          ))}
          <Suspense>
            <PushOnlyCards
              pushOnly={pushOnly}
              metricsFor={metricsFor}
              heading={active.length === 0}
              now={now}
            />
          </Suspense>
        </div>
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

        <Suspense fallback={<ListsSkeleton />}>
          <ReadyToAdd {...pushOnlyProps} />
        </Suspense>
      </section>

      <PlanOrdersSection vendorId={user.id} />
    </PageContainer>
  );
}

function KitsHeading() {
  return (
    <h2 className="font-display text-lg font-bold tracking-tight">Your kits</h2>
  );
}

function PushOnlyCards({
  pushOnly,
  metricsFor,
  heading,
  now,
}: {
  pushOnly: Promise<KitTile[]>;
  metricsFor: (slug: string) => Promise<VendorMetricsResult>;
  heading: boolean;
  now: number;
}) {
  const tiles = use(pushOnly);
  return (
    <>
      {heading && tiles.length > 0 && (
        <div className="sm:col-span-2">
          <KitsHeading />
        </div>
      )}
      {tiles.map((t) => (
        <VendorKitCard
          key={t.slug}
          tile={t}
          metrics={metricsFor(t.slug)}
          now={now}
          hasOwnPlan={false}
        />
      ))}
    </>
  );
}

/** A card for every kit the vendor doesn't already have. */
function ReadyToAdd({
  links,
  pushOnly,
  provisionableSlugs,
}: {
  links: { product_slug: string }[];
  pushOnly: Promise<KitTile[]>;
  provisionableSlugs: Set<string>;
}) {
  const readyToAdd = addableKits([
    ...links,
    ...use(pushOnly).map((t) => ({ product_slug: t.slug })),
  ]);
  if (readyToAdd.length === 0) return null;
  return (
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
  );
}
