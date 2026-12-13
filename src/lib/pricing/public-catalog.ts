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
}

interface PublicFounders {
  cap: number;
  spots_left: number;
  closes_at: string | null;
  open: boolean;
  monthly_cents: number;
  annual_cents: number;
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

async function loadPublicFounders(
  founderMonthlyCents: number,
): Promise<PublicFounders | null> {
  try {
    const offer = await loadFounderOffer(Date.now());
    return {
      cap: offer.cap,
      spots_left: offer.spotsLeft,
      closes_at: offer.closesAt ? offer.closesAt.toISOString() : null,
      open: offer.open,
      monthly_cents: founderMonthlyCents,
      annual_cents: annualCents(founderMonthlyCents),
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
      "slug, kind, monthly_cents, included_kits, active, price_cents, duration_days, founder_monthly_cents",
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

  // The founder price lives on the plan it discounts; no priced plan, no offer.
  const founderMonthlyCents = active.find(
    (p) => p.founderMonthlyCents,
  )?.founderMonthlyCents;
  const founders = founderMonthlyCents
    ? await loadPublicFounders(founderMonthlyCents)
    : null;

  return {
    plans,
    ...(founders ? { founders } : {}),
    event_pass: {
      price_cents: eventPassChargeCents(terms),
      days: terms.durationDays,
    },
  };
}
