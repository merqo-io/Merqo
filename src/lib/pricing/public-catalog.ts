import { createServerClient } from "@supabase/ssr";
import { annualCents, eventPassChargeCents } from "./calc";
import { parsePlanRows } from "./catalog";
import { planLabel } from "./format";
import { loadFounderOffer } from "@/lib/entitlements/founder-offer";

interface PublicPlan {
  slug: string;
  kind: string;
  name: string;
  monthly_cents: number;
  annual_cents: number;
  kits: string[];
}

interface PublicEventPass {
  price_cents: number;
  days: number;
  /** Legacy shape, kept until every kit parses price_cents. */
  per_cup_cents: number;
  min_cents: number;
  cap_cents: number;
}

interface PublicFounders {
  cap: number;
  spots_left: number;
  closes_at: string | null;
  open: boolean;
}

export interface PublicPlanCatalog {
  plans: PublicPlan[];
  event_pass: PublicEventPass;
  /** Omitted when the offer status cannot be read, so plans still load. */
  founders?: PublicFounders;
}

// Anon key and an empty cookie adapter: RLS already limits anon to active
// rows, and reading no cookies keeps the route cacheable at the CDN.
function createAnonClient() {
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      db: { schema: "merqo" },
      cookies: { getAll: () => [], setAll: () => {} },
      auth: { autoRefreshToken: false, persistSession: false },
    },
  );
}

async function loadPublicFounders(): Promise<PublicFounders | null> {
  try {
    const offer = await loadFounderOffer(Date.now());
    return {
      cap: offer.cap,
      spots_left: offer.spotsLeft,
      closes_at: offer.closesAt ? offer.closesAt.toISOString() : null,
      open: offer.open,
    };
  } catch (err) {
    console.error("public plans: founder offer unavailable", err);
    return null;
  }
}

/**
 * Active catalog for unauthenticated consumers (kit plan pages). Selects only
 * catalog columns and filters inactive rows again in code so a policy change
 * can never leak them through this route.
 */
export async function loadPublicPlanCatalog(): Promise<PublicPlanCatalog> {
  const supabase = createAnonClient();
  const { data, error } = await supabase
    .from("plans")
    .select(
      "slug, kind, monthly_cents, included_kits, active, per_cup_cents, min_cents, cap_cents, duration_days",
    )
    .eq("active", true)
    .order("monthly_cents", { ascending: true })
    .order("slug", { ascending: true });
  if (error) throw new Error(`public plans read failed: ${error.message}`);

  const active = parsePlanRows(data ?? []).filter((p) => p.active);
  const terms = active.find((p) => p.kind === "event_pass")?.eventPass;
  if (!terms) throw new Error("public plans: no active event pass terms");

  const plans = active
    .filter((p) => p.kind !== "event_pass")
    .sort((a, b) => a.monthlyCents - b.monthlyCents)
    .map((p) => ({
      slug: p.slug,
      kind: p.kind,
      name: planLabel(p.slug),
      monthly_cents: p.monthlyCents,
      annual_cents: annualCents(p.monthlyCents),
      kits: p.includedKits,
    }));

  const founders = await loadPublicFounders();

  return {
    plans,
    ...(founders ? { founders } : {}),
    event_pass: {
      price_cents: eventPassChargeCents(terms),
      days: terms.durationDays,
      per_cup_cents: terms.perCupCents,
      min_cents: terms.minCents,
      cap_cents: terms.capCents,
    },
  };
}
