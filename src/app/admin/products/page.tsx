import { requireMerqoTeam } from "@/lib/team";
import { listLiveProducts, listPushOnlyProducts } from "@/lib/products";
import { fetchProductMetrics } from "@/lib/metrics-client";
import { EmptyState, PageHeader } from "@merqo/ui";
import { ProductHealthCard } from "./product-health-card";
import { TenantHealthSection } from "./tenant-health-section";
import { ADMIN_WIDTH } from "../page-width";

export const revalidate = 0;

export const metadata = { title: "Products" };

export default async function AdminProductsPage() {
  await requireMerqoTeam();
  const products = await listLiveProducts();
  // Tenant health is secondary: a failed push-only read must not take down the
  // per-kit cards, so it degrades to grant-only health.
  const pushOnlyProducts = await listPushOnlyProducts().catch(
    (err: unknown) => {
      console.error(
        "admin products: push-only registry read failed",
        err instanceof Error ? err.message : "unknown",
      );
      return [];
    },
  );
  const results = await Promise.all(
    products.map((p) => fetchProductMetrics(p)),
  );

  // eslint-disable-next-line react-hooks/purity -- the wall clock is read once per request on purpose
  const now = Date.now();

  return (
    <main className={`${ADMIN_WIDTH} px-5 py-8`}>
      <PageHeader eyebrow="Admin" title="Products" className="mb-0">
        Per-kit performance and health, then which vendors need attention.
      </PageHeader>

      {products.length === 0 ? (
        <EmptyState
          size="compact"
          className="mt-6"
          title="No live products yet. Kits show up here once they go live."
        />
      ) : (
        <section className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {products.map((p, i) => (
            <ProductHealthCard
              key={p.slug}
              name={p.name}
              result={results[i]}
              now={now}
            />
          ))}
        </section>
      )}

      <TenantHealthSection
        products={products}
        pushOnlyProducts={pushOnlyProducts}
      />
    </main>
  );
}
