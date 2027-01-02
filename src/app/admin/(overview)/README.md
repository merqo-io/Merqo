# admin/(overview)

The `/admin` page. The route group keeps its skeleton, which is titled
"Overview", away from the other staff pages; the URL is unchanged.

- `page.tsx` — `AdminOverviewPage` (`revalidate = 0`), laid out by
  `@merqo/ui`'s `AdminOverview`. Needs attention lists plan payments marked as paid first (while plan orders are on), then flagged vendors (with
  the reason per kit), a count of vendors no health check reached, waitlisted
  vendors, open support messages (with their Resolve button), pending upgrade
  requests and a row for each kit whose requests could not be read. Vendor
  sorts show five rows and then link to the full list. Support messages past
  the fifth are paged in a section below, since no other page holds them; when
  the attention list cannot load, all of them are. Vendor rows link to
  `/admin/vendors/<user id>`, looked up once for all of them; an address with no
  account is plain text, as is every one when the lookup fails. Key numbers each name their period. The
  Products panel holds `StatusBanner` and `ProductGrid`, and the onboarding
  counts are shortcuts. A failed read shows as an error or "Unavailable", never
  as zero. It fetches kit metrics before tenant health so the per-vendor kit
  calls cannot inflate metric latency and mark healthy kits lagging; push-only
  kits get a card but stay out of the counts and totals. One without a
  `metrics_url` is not asked for metrics and shows as not connected; one with a
  URL whose fetch fails shows as down. The banner names both, and a lagging
  one.
- `loading.tsx` — `AdminOverviewSkeleton`.
- `page.test.tsx`, `loading.test.tsx` — attention reasons and links, metric
  values and periods, shortcuts, empty and failed states, fetch order.

The page's parts live one folder up, in `admin/`.
