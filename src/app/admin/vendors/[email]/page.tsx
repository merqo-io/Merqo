import { createHash } from "node:crypto";
import { z } from "zod";
import Link from "next/link";
import { BackButton, EmptyState, PageHeader, sgDayKey } from "@merqo/ui";
import { notFound } from "next/navigation";
import { requireMerqoTeam } from "@/lib/team";
import { getVendorGrant, listProducts, recordAudit } from "@/lib/admin";
import { Badge } from "@merqo/ui/primitives";
import { GrantForm } from "../grant-form";
import { RevokeButton } from "../revoke-button";
import { listLiveProducts, listPushOnlyProducts } from "@/lib/products";
import { syncRowGrantsAccess } from "@/lib/entitlements/sync-access";
import { getVendorActivity } from "@/lib/vendor-activity-client";
import { loadPlanCatalog } from "@/lib/pricing/catalog";
import {
  countFounders,
  findVendorId,
  loadFounderNumber,
  loadSyncRows,
  loadVendorEventPasses,
  loadVendorSubscriptions,
} from "@/lib/entitlements/store";
import { getPendingRequest } from "@/lib/subscription-requests";
import { VendorActivityCard } from "./vendor-activity-card";
import { getEventPassUsage } from "@/lib/event-pass-usage-client";
import { loadFounderOffer } from "@/lib/entitlements/founder-offer";
import { founderPricingFor } from "@/lib/entitlements/founder-pricing";
import { SubscriptionSection } from "./subscription-section";
import { TrialSection } from "./trial-section";
import { loadVendorTrial } from "@/lib/entitlements/trial-store";
import { listVendorPayments } from "@/lib/entitlements/ledger";
import { PaymentForm } from "../../billing/payment-form";
import { PaymentList } from "../../billing/payment-list";

export const revalidate = 0;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ email: string }>;
}) {
  const { email } = await params;
  return { title: decodeURIComponent(email) };
}

async function loadBilling(vendorId: string, requestId: string | undefined) {
  const [
    subscriptions,
    eventPasses,
    syncRows,
    founderCount,
    founderNumber,
    catalog,
    request,
    founderOffer,
  ] = await Promise.all([
    loadVendorSubscriptions(vendorId),
    loadVendorEventPasses(vendorId),
    loadSyncRows(vendorId),
    countFounders(),
    loadFounderNumber(vendorId),
    loadPlanCatalog(),
    z.string().uuid().safeParse(requestId).success
      ? getPendingRequest(requestId as string, vendorId)
      : null,
    loadFounderOffer(Date.now()),
  ]);
  const pass = catalog.find((p) => p.kind === "event_pass" && p.active);
  const nowMs = Date.now();
  // Usage is only meaningful once a pass has started; settled and cancelled
  // passes show recorded figures instead of a live read.
  const live = eventPasses.filter(
    (p) => p.status === "active" && Date.parse(p.startsAt) <= nowMs,
  );
  const passUsage = Object.fromEntries(
    await Promise.all(
      live.map(
        async (p) =>
          [
            p.id,
            await getEventPassUsage({
              vendorId,
              startsAt: p.startsAt,
              endsAt: p.endsAt,
            }),
          ] as const,
      ),
    ),
  );
  return {
    subscriptions,
    eventPasses,
    passUsage,
    syncRows,
    founderCount,
    founderNumber,
    founderPlans: catalog
      .filter((p) => founderPricingFor(p, founderOffer.open, subscriptions))
      .map((p) => p.slug),
    plans: catalog.filter(
      (p) => p.active && (p.kind === "kit" || p.kind === "bundle"),
    ),
    eventTerms: pass?.eventPass ?? null,
    request: request
      ? { id: request.id, planSlug: request.planSlug, kind: request.kind }
      : null,
  };
}

export default async function VendorDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ email: string }>;
  searchParams: Promise<{ request?: string }>;
}) {
  const { user } = await requireMerqoTeam();
  const { email: raw } = await params;
  const email = decodeURIComponent(raw);
  const { request: requestId } = await searchParams;
  const [grant, products] = await Promise.all([
    getVendorGrant(email),
    listProducts(),
  ]);
  if (!grant) notFound();

  // A short hash keeps a second copy of the email out of the audit log.
  const emailHash = createHash("sha256")
    .update(grant.email.toLowerCase())
    .digest("hex")
    .slice(0, 12);
  await recordAudit(user.id, "view_vendor", null, { email_hash: emailHash });

  const activeSlugs = new Set(
    grant.kits.filter((k) => k.status === "active").map((k) => k.slug),
  );
  const vendorId = await findVendorId(grant.email);
  const [billing, trial, payments] = vendorId
    ? await Promise.all([
        loadBilling(vendorId, requestId),
        loadVendorTrial(vendorId),
        listVendorPayments(vendorId, grant.email),
      ])
    : [null, null, []];
  // printkit has no grant row (its entitlement derives from the qkit Full
  // tier), so a push-only kit counts as the vendor's once a sync row grants it.
  const syncedSlugs = new Set(
    (billing?.syncRows ?? []).filter(syncRowGrantsAccess).map((r) => r.kitSlug),
  );
  const [liveProducts, pushOnlyProducts] = await Promise.all([
    listLiveProducts(),
    listPushOnlyProducts(),
  ]);
  const activityCandidates = [
    ...liveProducts.filter((p) => activeSlugs.has(p.slug)),
    ...pushOnlyProducts.filter((p) => syncedSlugs.has(p.slug)),
  ];
  const activityResults = await Promise.all(
    activityCandidates.map((p) => getVendorActivity(p, grant.email)),
  );
  const pushOnlySlugs = pushOnlyProducts.map((p) => p.slug);
  // eslint-disable-next-line react-hooks/purity -- the wall clock is read once per request on purpose
  const now = Date.now();

  return (
    <main className="mx-auto max-w-7xl space-y-8 px-5 py-8">
      <PageHeader
        back={
          <BackButton
            href="/admin/vendors"
            label="All vendors"
            LinkComponent={Link}
          />
        }
        eyebrow="Admin"
        title={<span className="break-all">{grant.email}</span>}
      >
        Kits, subscriptions and activity for this vendor.
      </PageHeader>

      <section>
        <h2 className="font-display text-lg font-bold">Kits</h2>
        {grant.kits.length === 0 ? (
          <EmptyState
            size="compact"
            className="mt-3"
            title="No kits yet. Grant one below."
          />
        ) : (
          <ul className="mt-3 space-y-2">
            {grant.kits.map((k) => (
              <li
                key={k.slug}
                className="flex items-center justify-between rounded-xl border bg-card p-3.5 shadow-sm"
              >
                <span className="flex items-center gap-2 text-sm">
                  <span className="font-mono">{k.slug}</span>
                  <Badge
                    variant={k.status === "active" ? "success" : "muted"}
                    className="border-0 px-1.5 py-0"
                  >
                    {k.status}
                  </Badge>
                </span>
                <RevokeButton email={grant.email} slug={k.slug} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {billing ? (
        <SubscriptionSection
          email={grant.email}
          {...billing}
          pushOnlySlugs={pushOnlySlugs}
          today={sgDayKey(now)}
          nowMs={now}
        />
      ) : (
        <EmptyState
          size="compact"
          title="This vendor has no merqo account yet, so subscriptions and event passes unlock after they sign in once."
        />
      )}

      {billing && (
        <TrialSection email={grant.email} trial={trial} nowMs={now} />
      )}

      {billing && (
        <section className="rounded-xl border bg-card p-5 shadow-sm">
          <h2 className="font-display text-lg font-bold">Payments</h2>
          <PaymentForm fixedEmail={grant.email} today={sgDayKey(now)} />
          <PaymentList
            payments={payments}
            email={grant.email}
            showVendor={false}
          />
        </section>
      )}

      {activityCandidates.length > 0 && (
        <section>
          <h2 className="font-display text-lg font-bold">Activity</h2>
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {activityResults.map((result, i) => (
              <VendorActivityCard
                key={activityCandidates[i].slug}
                slug={activityCandidates[i].slug}
                result={result}
                now={now}
              />
            ))}
          </div>
        </section>
      )}

      <section className="rounded-xl border bg-card p-5 shadow-sm">
        <h2 className="font-display text-lg font-bold">Grant a kit</h2>
        <GrantForm products={products} defaultEmail={grant.email} />
      </section>
    </main>
  );
}
