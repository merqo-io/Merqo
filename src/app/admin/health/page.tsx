import { redirect } from "next/navigation";
import { requireMerqoTeam } from "@/lib/team";

// Legacy URL; health is now a section of Products.
export default async function AdminHealthRedirect(): Promise<never> {
  await requireMerqoTeam();
  redirect("/admin/products");
}
