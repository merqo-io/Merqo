import { createHash } from "node:crypto";
import { z } from "zod";
import Link from "next/link";
import {
  ADMIN_MAIN,
  adminActivityHref,
  AdminVendorPage,
  ElevatedCard,
  EmptyState,
  PageHeader,
  sgDayKey,
} from "@merqo/ui";
import { notFound, redirect } from "next/navigation";
import { requireMerqoTeam } from "@/lib/team";
import {
  getVendorEmail,
  getVendorGrant,
  hasVendorRecord,
  listProducts,
  recordAudit,
} from "@/lib/admin";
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
import {
  getPendingRequest,
  getVendorPendingRequest,
} from "@/lib/subscription-requests";
import { VendorActivityCard } from "./vendor-activity-card";
import { getEventPassUsage } from "@/lib/event-pass-usage-client";
import { loadFounderOffer } from "@/lib/entitlements/founder-offer";
import { founderPricingFor } from "@/lib/entitlements/founder-pricing";
import { statusLabel } from "./subscription-labels";
import { StateBadge, statusTone } from "./status-badges";
import { subscriptionPanels } from "./subscription-section";
import { TrialSection } from "./trial-section";
import { loadVendorTrial } from "@/lib/entitlements/trial-store";
import { listVendorPayments } from "@/lib/entitlements/ledger";
import { PaymentForm } from "../../billing/payment-form";
import { PaymentList } from "../../billing/payment-list";
import { listActivity } from "@/lib/admin-activity";
import { admin, FILTER_ACTIONS } from "@/lib/admin-manifest";
import { headerStatus, vendorAttention, vendorFacts } from "./vendor-summary";

export const revalidate = 0;

// A fixed title: the browser keeps titles in history, so no address goes in it.
export const metadata = { title: "Vendor" };

const ALL_ACTIVITY = { action: null, from: null, to: null, page: 1 };
const RECENT = 10;

const isRequestId = (value: unknown): value is string =>
  z.string().uuid().safeParse(value).success;

function decodeRef(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    notFound();
  }
}

/** Email addresses are still accepted so that saved links keep working. */
async function redirectFromEmail(
  email: string,
  search: Record<string, string | string[] | undefined>,
): Promise<never> {
  const vendorId = await findVendorId(email.toLowerCase());
  // The flag explains the landing without putting the address in this URL.
  if (!vendorId) redirect("/admin/vendors?no-account=1");
  const query = new URLSearchParams(
    Object.entries(search).flatMap(([key, value]) =>
      [value ?? []].flat().map((v) => [key, v]),
    ),
  ).toString();
  const suffix = query ? `?${query}` : "";
  redirect(`/admin/vendors/${vendorId}${suffix}`);
}

function ActivityLogLink({ vendorId }: { vendorId: string }) {
  return (
    <Link
      href={`/admin/activity?vendor=${vendorId}`}
      className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4"
    >
      Admin activity log
    </Link>
  );
}

// Any account has an ID, staff and customers included, so one with nothing on
// it is offered no billing or access controls.
function UnknownAccount({
  email,
  vendorId,
}: {
  email: string;
  vendorId: string;
}) {
  return (
    <main className={`${ADMIN_MAIN} space-y-8`}>
      <PageHeader
        eyebrow="Admin"
        title={<span className="break-all">{email}</span>}
      />
      <EmptyState
        size="compact"
        title="This account has no kits or billing records, so it may not be a vendor."
      />
      <div className="flex flex-wrap gap-x-6">
        <Link
          href="/admin/vendors"
          className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4"
        >
          Grant a kit from the vendor list
        </Link>
        <ActivityLogLink vendorId={vendorId} />
      </div>
    </main>
  );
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
    isRequestId(requestId) ? getPendingRequest(requestId, vendorId) : null,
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
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user } = await requireMerqoTeam();
  const ref = decodeRef((await params).id);
  const search = await searchParams;
  if (ref.includes("@")) await redirectFromEmail(ref, search);
  if (!z.guid().safeParse(ref).success) notFound();
  const vendorId = ref.toLowerCase();
  const email = await getVendorEmail(vendorId);
  if (!email) notFound();
  const requestId =
    typeof search.request === "string" ? search.request : undefined;
  const [linked, products] = await Promise.all([
    getVendorGrant(email),
    listProducts(),
  ]);
  // An account keeps its page, and its billing history, after the last kit goes.
  const grant = linked ?? { email: email.toLowerCase(), kits: [] };

  // A short hash keeps a second copy of the email out of the audit log.
  const emailHash = createHash("sha256")
    .update(grant.email.toLowerCase())
    .digest("hex")
    .slice(0, 12);
  await recordAudit(user.id, "view_vendor", vendorId, {
    email_hash: emailHash,
  });

  if (grant.kits.length === 0 && !(await hasVendorRecord(vendorId))) {
    return <UnknownAccount email={grant.email} vendorId={vendorId} />;
  }

  const activeSlugs = new Set(
    grant.kits.filter((k) => k.status === "active").map((k) => k.slug),
  );
  const [billing, trial, payments, recent, openRequest] = await Promise.all([
    loadBilling(vendorId, requestId),
    loadVendorTrial(vendorId),
    listVendorPayments(vendorId, grant.email),
    listActivity({ ...ALL_ACTIVITY, vendor: vendorId }, { hideViews: true }),
    getVendorPendingRequest(vendorId),
  ]);
  // printkit has no grant row (its entitlement derives from the qkit Full
  // tier), so a push-only kit counts as the vendor's once a sync row grants it.
  const syncedSlugs = new Set(
    billing.syncRows.filter(syncRowGrantsAccess).map((r) => r.kitSlug),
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

  const kitsPanel =
    grant.kits.length === 0 ? (
      <EmptyState size="compact" title="No kits yet. Grant one above." />
    ) : (
      <ul className="space-y-2">
        {grant.kits.map((k) => (
          <ElevatedCard
            as="li"
            key={k.slug}
            className="flex flex-wrap items-center justify-between gap-2 p-3.5"
          >
            <span className="flex items-center gap-2 text-sm">
              <span className="font-mono">{k.slug}</span>
              <StateBadge
                tone={statusTone(k.status)}
                label={statusLabel(k.status)}
              />
            </span>
            <RevokeButton email={grant.email} slug={k.slug} />
          </ElevatedCard>
        ))}
      </ul>
    );

  const accessPanels = [
    { title: "Kits", content: kitsPanel },
    ...subscriptionPanels({
      email: grant.email,
      ...billing,
      pushOnlySlugs,
      today: sgDayKey(now),
      nowMs: now,
    }),
  ];
  const panels = [
    ...accessPanels,
    {
      title: "Free trial",
      content: <TrialSection email={grant.email} trial={trial} nowMs={now} />,
    },
    {
      title: "Payments",
      content: (
        <ElevatedCard className="p-5">
          <PaymentForm fixedEmail={grant.email} today={sgDayKey(now)} />
          <PaymentList
            payments={payments}
            email={grant.email}
            showVendor={false}
          />
        </ElevatedCard>
      ),
    },
    {
      title: "Kit activity",
      content: activityCandidates.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {activityResults.map((result, i) => (
            <VendorActivityCard
              key={activityCandidates[i].slug}
              slug={activityCandidates[i].slug}
              result={result}
              now={now}
            />
          ))}
        </div>
      ),
    },
  ];

  const vendor = {
    name: grant.email,
    status: headerStatus(activityResults),
    facts: vendorFacts({
      kits: grant.kits,
      subscriptions: billing.subscriptions,
      eventPasses: billing.eventPasses,
      founderNumber: billing.founderNumber,
      trial,
      activity: activityResults,
      nowMs: now,
    }),
    attention: vendorAttention({
      kits: grant.kits,
      activity: activityResults,
      syncRows: billing.syncRows,
      request: openRequest,
      trial,
    }),
  };
  const actions = (
    <ElevatedCard className="w-full p-5">
      <h3 className="mb-3 text-sm font-semibold">Grant a kit</h3>
      <GrantForm products={products} defaultEmail={grant.email} />
    </ElevatedCard>
  );
  const activityHref = adminActivityHref("/admin/activity", {
    ...ALL_ACTIVITY,
    vendor: vendorId,
  });

  return (
    <AdminVendorPage
      manifest={admin}
      legacyActions={FILTER_ACTIONS}
      vendor={{ ...vendor, activity: recent?.rows.slice(0, RECENT) ?? null }}
      actions={actions}
      panels={panels}
      panelsLayout="wide"
      // What the vendor has access to on the left, money and usage on the right.
      // Counting the left group keeps the split when its panels change.
      firstColumnPanels={accessPanels.length}
      activityHref={activityHref}
      // Only the request is kept, because the grant form is prefilled from it.
      retryHref={
        isRequestId(requestId)
          ? `?request=${encodeURIComponent(requestId)}`
          : "?"
      }
      LinkComponent={Link}
    />
  );
}
