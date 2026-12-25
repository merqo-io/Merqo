import {
  accountLabel,
  FestiveBackdrop,
  FestiveStrip,
  getSwitchKits,
} from "@merqo/ui";
import { requireVendorSession } from "@/lib/vendor";
import { getAvatarUrl } from "@/lib/account";
import { DashboardNav } from "@/components/dashboard-nav";
import { DashboardTour } from "@/components/dashboard-tour";
import { Footer } from "@/components/landing/footer";
import { createServerClient } from "@/lib/supabase/server";
import { getOrCreateVendorProfile } from "@/lib/merqo-vendor-profile";
import { stampTourSeen } from "@/lib/tour-prefs";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Gate every /dashboard route once here (signed-in only); the page re-derives
  // links cheaply.
  const { user, isTeam } = await requireVendorSession();

  // A fresh user has no dashboard_prefs row at all yet (unlike a plain
  // column-on-an-existing-row, this table starts empty) — maybeSingle()
  // treats "no row" the same as "never marked seen".
  const supabase = await createServerClient();
  const [{ data: prefs }, profile] = await Promise.all([
    supabase
      .from("dashboard_prefs")
      .select("tour_seen_at")
      .eq("user_id", user.id)
      .maybeSingle(),
    getOrCreateVendorProfile(supabase, user.id, null),
  ]);

  // Durable "start" stamp, in addition to dashboard-tour.tsx's client-fired
  // one: this layout wraps every /dashboard/* route, so stamping here —
  // synchronously, as part of this request — lands before the response is
  // even sent, no matter what happens client-side afterwards. See
  // tour-actions.ts's stampTourSeen/markTourSeen comments for the hard-
  // navigation race this closes.
  if (!prefs?.tour_seen_at) {
    await stampTourSeen(supabase, user.id);
  }

  // One instant for every decoration, so the server HTML already holds them.
  const now = new Date().toISOString();

  return (
    <div className="flex min-h-screen flex-col">
      {/* `contents`: a sticky header needs the full-height parent as its box. */}
      <div className="contents print:hidden">
        <DashboardNav
          homeHref="/dashboard"
          homeLabel="merqo dashboard home"
          navLinks={[{ href: "/dashboard", label: "Overview" }]}
          accountLabel={accountLabel(user, profile.stall_name)}
          avatarUrl={getAvatarUrl(user)}
          switchTo={
            isTeam ? { href: "/admin", label: "Go to admin" } : undefined
          }
          // "merqo" is not a kit slug, so the whole kit family comes back:
          // the hub is where a vendor jumps into any kit.
          switchKits={getSwitchKits("merqo")}
          now={now}
        />
      </div>
      <FestiveStrip now={now} />
      {/* A flex column so the festive pattern can fill the room under a short page. */}
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-5 py-8 print:block">
        {children}
        <FestiveBackdrop now={now} />
      </main>
      <div className="contents print:hidden">
        <Footer showSignIn={false} />
      </div>
      <DashboardTour seen={!!prefs?.tour_seen_at} />
    </div>
  );
}
