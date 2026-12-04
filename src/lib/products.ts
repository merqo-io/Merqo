import { cache } from "react";
import { createServiceClient } from "@/lib/supabase/server";

export type RegistryRow = {
  slug: string;
  name: string;
  app_url: string | null;
  metrics_url: string | null;
  metrics_secret: string | null;
  provision_secret: string | null;
};

// Wrapped in React's request-scoped cache() — a page and the syncVendorKits()/
// provisionVendorKits() it also calls each ask for the live registry, and
// without this they'd hit merqo.products twice per render.
export const listLiveProducts = cache(async (): Promise<RegistryRow[]> => {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("products")
    .select(
      "slug, name, app_url, metrics_url, metrics_secret, provision_secret",
    )
    .eq("status", "live");
  if (error) throw new Error(`products read failed: ${error.message}`);
  return (data ?? []) as RegistryRow[];
});

// printkit is push-only: it receives entitlement pushes but is not a grantable
// kit, so it must never appear in listLiveProducts() surfaces.
export const listEntitlementTargets = cache(
  async (): Promise<RegistryRow[]> => {
    const supabase = await createServiceClient();
    const { data, error } = await supabase
      .from("products")
      .select(
        "slug, name, app_url, metrics_url, metrics_secret, provision_secret",
      )
      .in("status", ["live", "push_only"]);
    if (error) throw new Error(`products read failed: ${error.message}`);
    return (data ?? []) as RegistryRow[];
  },
);

// The push-only subset of listEntitlementTargets(). Used where a surface needs
// printkit's registry row (activity, tenant health) without making it grantable.
export const listPushOnlyProducts = cache(async (): Promise<RegistryRow[]> => {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("products")
    .select(
      "slug, name, app_url, metrics_url, metrics_secret, provision_secret",
    )
    .eq("status", "push_only");
  if (error) throw new Error(`products read failed: ${error.message}`);
  return (data ?? []) as RegistryRow[];
});
