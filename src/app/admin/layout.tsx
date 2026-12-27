import { requireMerqoTeam } from "@/lib/team";
import { hasActiveVendorAccess } from "@/lib/vendor";
import { getAvatarUrl } from "@/lib/account";
import { planOrdersEnabled } from "@/lib/plan-orders/flag";
import { Footer } from "@/components/landing/footer";
import { AdminFrame } from "./admin-frame";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Gate every /admin route once here; child pages re-derive the user cheaply.
  const { user } = await requireMerqoTeam();
  const canSwitch = user.email
    ? await hasActiveVendorAccess(user.email)
    : false;

  return (
    <AdminFrame
      accountLabel={user.email ?? ""}
      avatarUrl={getAvatarUrl(user)}
      canSwitch={canSwitch}
      planOrders={planOrdersEnabled()}
      footer={<Footer showSignIn={false} />}
    >
      {children}
    </AdminFrame>
  );
}
