import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { KITS, WAITLISTABLE_SLUGS, type Kit } from "@/lib/kits";
import type { GrantStatus } from "@/lib/admin";
import { createServerClient } from "@/lib/supabase/server";
import { isLegalCurrent, LEGAL_VERSIONS } from "@merqo/ui";
import { latestLegalVersions } from "@/lib/legal-versions";

export type HomeDestination = "/admin" | "/dashboard";

export type KitTile = {
  slug: string;
  name: string;
  tagline: string;
  href: string | null;
  /** Only meaningful on an active tile — the tier Merqo last derived for it. */
  plan?: string | null;
  /** Only meaningful on an active tile — when syncVendorKits last confirmed
   *  this link, null if it's never been through a sync (e.g. granted by
   *  hand on /admin/vendors rather than self-serve signup). */
  lastVerifiedAt?: string | null;
};

export type VendorLink = {
  product_slug: string;
  status: GrantStatus;
  plan: string | null;
  last_verified_at?: string | null;
};

/** Where a signed-in user belongs after login. Team members land on the admin
 *  console; everyone else lands on the dashboard, which is open to any
 *  signed-in user and adapts to how many kits they have. Pure — unit-tested. */
export function resolveHome(input: { isTeam: boolean }): HomeDestination {
  return input.isTeam ? "/admin" : "/dashboard";
}

/** Map a vendor's link rows onto display tiles via the static KITS config.
 *  KITS is the display allow-list — an unknown slug is dropped, not rendered. */
export function tilesForLinks(
  links: {
    product_slug: string;
    status: GrantStatus;
    plan?: string | null;
    last_verified_at?: string | null;
  }[],
): { active: KitTile[]; pending: KitTile[]; needsSetup: KitTile[] } {
  const bySlug = new Map(KITS.map((k) => [k.slug, k]));
  const active: KitTile[] = [];
  const pending: KitTile[] = [];
  const needsSetup: KitTile[] = [];
  for (const l of links) {
    const kit = bySlug.get(l.product_slug);
    if (!kit) continue;
    const tile: KitTile = {
      slug: kit.slug,
      name: kit.name,
      tagline: kit.tagline,
      href: kit.href ?? null,
      plan: l.status === "active" ? l.plan : undefined,
      lastVerifiedAt: l.status === "active" ? l.last_verified_at : undefined,
    };
    if (l.status === "active") active.push(tile);
    else if (l.status === "needs_setup") needsSetup.push(tile);
    else pending.push(tile);
  }
  return { active, pending, needsSetup };
}

/** Kits the vendor has no vendor_links row for at all (not active, not
 *  waitlist) — the "you haven't joined this yet" set for the self-serve
 *  add-a-kit section. Returns full Kit records (not a narrower KitTile
 *  projection) so callers can render description/features. Pure — tested. */
export function addableKits(
  links: { product_slug: string }[],
  kits: Kit[] = KITS,
): Kit[] {
  const linked = new Set(links.map((l) => l.product_slug));
  return kits.filter((k) => !linked.has(k.slug));
}

/** Kits the vendor has no vendor_links row for AND that actually support
 *  push-provisioning right now — the "Add to my dashboard" set for the
 *  self-serve activate buttons. kits.ts's readiness status is a display tier
 *  for the landing page, not a provisioning-capability signal. Callers must
 *  derive `liveSlugs` from the real capability source — `listLiveProducts()` rows that have a `provision_secret` set —
 *  never from kits.ts alone. Pure — tested. */
export function provisionableKits(
  links: { product_slug: string }[],
  liveSlugs: Set<string> | string[],
  kits: Kit[] = KITS,
): Kit[] {
  const linked = new Set(links.map((l) => l.product_slug));
  const live = liveSlugs instanceof Set ? liveSlugs : new Set(liveSlugs);
  return kits.filter((k) => live.has(k.slug) && !linked.has(k.slug));
}

/** What the dashboard offers on an unadded kit's card. An early-access kit with no
 *  one-click provisioning has nothing to log in to yet, so it points at the
 *  waitlist instead of the kit's login. */
export function kitCardAction(
  kit: Kit,
  provisionable: boolean,
): "activate" | "waitlist" | "login" {
  if (provisionable) return "activate";
  return WAITLISTABLE_SLUGS.includes(kit.slug) ? "waitlist" : "login";
}

/** True when the vendor has at least one active kit that is renderable (its slug
 *  is in KITS). Keeps the routing gate and the rendered tiles agreeing on what
 *  "active" means, so an active link to an unknown slug routes to pending rather
 *  than an empty dashboard. */
export function hasRenderableActiveKit(
  links: { product_slug: string; status: GrantStatus }[],
): boolean {
  return tilesForLinks(links).active.length > 0;
}

/** True when the vendor has an active link to this specific kit slug — the
 *  one-slug version of hasRenderableActiveKit, used to gate the self-serve
 *  upgrade-request action so it can't be invoked for a kit the vendor
 *  doesn't actually use. Pure — tested. */
export function hasActiveLinkFor(
  links: { product_slug: string; status: GrantStatus }[],
  slug: string,
): boolean {
  return links.some((l) => l.product_slug === slug && l.status === "active");
}

/** Read the signed-in user, team membership, and their own vendor_links.
 *  Explicitly filtered by email — RLS on vendor_links additionally grants
 *  team members read access to EVERY vendor's rows (so admin pages can
 *  browse all vendors), so relying on RLS alone here would leak every
 *  vendor's links into a team caller's "own kits" view. Non-redirecting —
 *  callers decide routing. */
export async function loadVendorContext(): Promise<{
  user: User | null;
  isTeam: boolean;
  links: VendorLink[];
}> {
  const supabase = await createServerClient();
  let user: User | null = null;
  try {
    const { data, error } = await supabase.auth.getUser();
    user = error ? null : data.user;
  } catch {
    return { user: null, isTeam: false, links: [] };
  }
  if (!user) return { user: null, isTeam: false, links: [] };

  const linksQuery = user.email
    ? supabase
        .from("vendor_links")
        .select("product_slug, status, plan, last_verified_at")
        .eq("email", user.email.toLowerCase())
    : null;

  const [teamRes, linksRes] = await Promise.all([
    supabase
      .from("merqo_team")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle(),
    linksQuery ?? Promise.resolve({ data: [] as VendorLink[], error: null }),
  ]);
  // A read error here is a config/grant fault (e.g. PGRST106 or a missing grant),
  // NOT "no kits" — surface it loudly rather than silently emptying the dashboard.
  if (teamRes.error)
    throw new Error(`merqo_team read failed: ${teamRes.error.message}`);
  if (linksRes.error)
    throw new Error(`vendor_links read failed: ${linksRes.error.message}`);

  return {
    user,
    isTeam: !!teamRes.data,
    links: (linksRes.data ?? []) as VendorLink[],
  };
}

/** True when this vendor's most-recent terms + privacy acceptances both match
 *  the versions @merqo/ui's LEGAL_VERSIONS currently requires. Read directly
 *  from Postgres — merqo owns legal_acceptances locally, unlike the kits in
 *  Phase 3, which go through /api/merqo/legal-status instead. */
async function hasCurrentLegalAcceptance(email: string): Promise<boolean> {
  const supabase = await createServerClient();
  let accepted = {};
  try {
    accepted = await latestLegalVersions(supabase, email, ["terms", "privacy"]);
  } catch (err) {
    // Failing closed bounces the vendor to /legal/accept; log the cause so a
    // read failure is distinguishable from a genuinely missing acceptance.
    const detail =
      err instanceof Error
        ? { message: err.message, code: (err as { code?: unknown }).code }
        : { message: String(err) };
    console.error(
      "hasCurrentLegalAcceptance: legal acceptance read failed",
      detail,
    );
    return false;
  }
  const current = isLegalCurrent(accepted, LEGAL_VERSIONS);
  if (!current) {
    console.warn("hasCurrentLegalAcceptance: legal acceptance not current", {
      accepted,
      required: LEGAL_VERSIONS,
    });
  }
  return current;
}

/** Gate a /dashboard page on being signed in, with a current legal
 *  acceptance on file. The dashboard is open to every authenticated user and
 *  adapts to how many kits they have (a seller with none gets a "pick a kit"
 *  surface); a stale or missing acceptance bounces to the /legal/accept
 *  interstitial instead. The legal check is nested inside the signed-in
 *  branch (not a second top-level `if`) so it never runs — and never
 *  dereferences `user` — once the no-session redirect has already fired.
 *  Returns isTeam so the dashboard layout can offer a switch link to /admin
 *  for dual-role accounts. */
export async function requireVendorSession(): Promise<{
  user: User;
  links: VendorLink[];
  isTeam: boolean;
}> {
  const { user, isTeam, links } = await loadVendorContext();
  if (!user) {
    redirect("/login");
  } else if (user.email && !(await hasCurrentLegalAcceptance(user.email))) {
    redirect("/legal/accept");
  }
  return { user, links, isTeam };
}

/** Whether this email has any active vendor kit — used only by the admin
 *  layout (already holding the signed-in user's email via requireMerqoTeam)
 *  to decide whether to show a "view vendor dashboard" switch link.
 *  Explicitly filters by email rather than relying on RLS alone: the
 *  vendor_links_own_select policy also grants team members read access to
 *  EVERY vendor's rows (so they can administer them elsewhere), so an
 *  unfiltered read here would show the switch link to any team member, not
 *  just one who genuinely also holds an active kit themselves. Best-effort:
 *  a read error hides the link rather than breaking the whole /admin page
 *  over a decorative affordance. */
export async function hasActiveVendorAccess(email: string): Promise<boolean> {
  const supabase = await createServerClient();
  const { data, error } = await supabase
    .from("vendor_links")
    .select("product_slug, status")
    .eq("email", email.toLowerCase());
  if (error) return false;
  return hasRenderableActiveKit((data ?? []) as VendorLink[]);
}
