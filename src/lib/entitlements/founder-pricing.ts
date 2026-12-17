import type { Plan } from "@/lib/pricing/catalog";
import { FOUNDER_PLANS } from "./founder";
import { loadFounderOffer } from "./founder-offer";
import { loadVendorSubscriptions, type SubscriptionRow } from "./store";

/** "new" claims a founder spot; "renewal" re-grants a founder's own plan at
 *  their founder price without needing a free spot. */
export type FounderPricing = "new" | "renewal" | null;

export function founderPricingFor(
  plan: Pick<Plan, "slug" | "founderMonthlyCents">,
  offerOpen: boolean,
  subs: Pick<SubscriptionRow, "status" | "founder" | "planSlug">[],
): FounderPricing {
  if (!FOUNDER_PLANS.includes(plan.slug) || !plan.founderMonthlyCents) {
    return null;
  }
  if (
    subs.some(
      (s) => s.status === "active" && s.founder && s.planSlug === plan.slug,
    )
  ) {
    return "renewal";
  }
  if (subs.some((s) => s.founder)) return null;
  return offerOpen ? "new" : null;
}

export async function loadFounderPricing(
  vendorId: string,
  plan: Plan,
  now = Date.now(),
): Promise<FounderPricing> {
  const [offer, subs] = await Promise.all([
    loadFounderOffer(now),
    loadVendorSubscriptions(vendorId),
  ]);
  return founderPricingFor(plan, offer.open, subs);
}
