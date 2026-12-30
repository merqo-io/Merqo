import type { AdminOverviewProps } from "@merqo/ui";
import type { OnboardingCounts } from "@/lib/funnel";

type Group = NonNullable<AdminOverviewProps["shortcuts"]>[number];

/** Onboarding counts as shortcut rows.
 *  Deliberately shows no stage-to-stage conversion %: per OnboardingCounts'
 *  own contract, waitlisted/granted/using are distinct populations (not a
 *  single cohort narrowing stage to stage), so e.g. `using` routinely
 *  exceeds `granted` — a "% of previous stage" figure would read as a
 *  conversion rate but could print values like 200%, misrepresenting the
 *  data rather than merely rounding it oddly. */
export function onboardingShortcuts(
  counts: OnboardingCounts,
  loaded: { grants: boolean; using: boolean },
): Group {
  const value = (ok: boolean, n: number) => (ok ? n : "Unavailable");
  const href = loaded.grants ? "/admin/vendors" : undefined;
  return {
    title: "Onboarding today",
    items: [
      {
        label: "Waitlisted",
        value: value(loaded.grants, counts.waitlisted),
        href,
      },
      { label: "Granted", value: value(loaded.grants, counts.granted), href },
      // Summed from kit metrics, so no vendor list holds it.
      { label: "Using", value: value(loaded.using, counts.using) },
    ],
  };
}
