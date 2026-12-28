import { requireMerqoTeam } from "@/lib/team";
import { PageHeader, Section } from "@merqo/ui";
import { listVendorGrants, listProducts, vendorIdsByEmail } from "@/lib/admin";
import { FOUNDER_CAP, countFounders } from "@/lib/entitlements/store";
import { GrantForm } from "./grant-form";
import { VendorList } from "./vendor-list";

export const revalidate = 0;

export const metadata = { title: "Vendors" };

export default async function VendorsPage({
  searchParams,
}: {
  searchParams: Promise<{ "no-account"?: string }>;
}) {
  await requireMerqoTeam();
  const noAccount = (await searchParams)["no-account"] !== undefined;
  const [grants, products, founders] = await Promise.all([
    listVendorGrants(),
    listProducts(),
    countFounders(),
  ]);

  const vendorIds = await vendorIdsByEmail(grants.map((g) => g.email));

  return (
    <main className="mx-auto max-w-7xl space-y-10 px-5 py-8">
      <PageHeader eyebrow="Admin" title="Vendors">
        Grant kit access and see who owns what. Founder slots left:{" "}
        {Math.max(0, FOUNDER_CAP - founders)} of {FOUNDER_CAP}.
      </PageHeader>

      {noAccount && (
        <p role="status" className="rounded-xl border bg-muted p-4 text-sm">
          That email has no Merqo account yet, so it has no page. Search for it
          below.
        </p>
      )}

      <Section
        surface="elevated"
        title="Grant a kit"
        description="Give a vendor active access, even if they never joined the waitlist."
      >
        <GrantForm products={products} />
      </Section>

      <Section surface="none" title="All vendors">
        <VendorList grants={grants} vendorIds={vendorIds} products={products} />
      </Section>
    </main>
  );
}
