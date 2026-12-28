import { Section } from "@merqo/ui";
import type { RegistryRow } from "@/lib/products";
import { listVendorGrants, vendorIdsByEmail } from "@/lib/admin";
import { loadEmailsWithSyncRow } from "@/lib/entitlements/store";
import { getTenantHealth } from "@/lib/tenant-health";
import { TenantHealthTable } from "./tenant-health-table";

/**
 * Vendors with incidents in the last 72 hours, or work stuck or needing
 * attention, on any kit they are active on. The parent page has already
 * passed the team gate.
 */
export async function TenantHealthSection({
  products,
  pushOnlyProducts = [],
}: {
  products: RegistryRow[];
  /** Push-only kits (printkit): no grants, so a vendor counts as theirs once
   *  an entitlement sync row exists. */
  pushOnlyProducts?: RegistryRow[];
}) {
  const grants = await listVendorGrants();
  // Keyed by lowercased email so a push-only match merges with the grant row,
  // while the original-case address is what kits are called with.
  const byEmail = new Map<string, { email: string; kits: string[] }>(
    grants.map((g) => [
      g.email.toLowerCase(),
      {
        email: g.email,
        kits: g.kits.filter((k) => k.status === "active").map((k) => k.slug),
      },
    ]),
  );
  const pushOnlyEmails = await Promise.all(
    pushOnlyProducts.map(async (p) => {
      try {
        return [p.slug, await loadEmailsWithSyncRow(p.slug)] as const;
      } catch (err) {
        console.error(
          "tenant health: push-only vendor lookup failed",
          p.slug,
          err instanceof Error ? err.message : "unknown",
        );
        return [p.slug, [] as string[]] as const;
      }
    }),
  );
  for (const [slug, emails] of pushOnlyEmails) {
    for (const email of emails) {
      const existing = byEmail.get(email);
      byEmail.set(email, {
        email: existing?.email ?? email,
        kits: [...(existing?.kits ?? []), slug],
      });
    }
  }
  const vendors = [...byEmail.values()].filter((v) => v.kits.length > 0);
  const allProducts = [...products, ...pushOnlyProducts];
  const rows = await getTenantHealth(allProducts, vendors);
  // The lookup only adds links, so the rows still show when it fails.
  const vendorIds = await vendorIdsByEmail(rows.map((r) => r.email)).catch(
    (err: unknown): Record<string, string> => {
      console.error(
        "tenant health: vendor id lookup failed",
        err instanceof Error ? err.message : "unknown",
      );
      return {};
    },
  );
  // eslint-disable-next-line react-hooks/purity -- the wall clock is read once per request on purpose
  const now = Date.now();

  return (
    <Section
      surface="none"
      className="mt-10"
      title="Vendor health"
      description="Vendors with incidents in the last 72 hours, or work stuck or needing attention on any kit. Attention: needs action now. Stuck: work not moving. Quiet: no recent activity. Healthy: running normally."
    >
      <TenantHealthTable
        rows={rows}
        vendorIds={vendorIds}
        products={allProducts.map((p) => ({ slug: p.slug, name: p.name }))}
        now={now}
      />
    </Section>
  );
}
