import { notFound } from "next/navigation";
import {
  ADMIN_MAIN,
  ElevatedCard,
  EmptyState,
  PageHeader,
  formatMoney,
} from "@merqo/ui";
import { Badge, Button } from "@merqo/ui/primitives";
import { requireMerqoTeam } from "@/lib/team";
import { planOrdersEnabled } from "@/lib/plan-orders/flag";
import { paykitReviewUrl } from "@/lib/paykit/client";
import {
  listRecentOrders,
  vendorEmail,
  type PlanOrder,
} from "@/lib/plan-orders/store";
import { isStuckGrant } from "@/lib/plan-orders/service";
import { isClosable } from "@/lib/plan-orders/close";
import {
  CLOSED_AS_REFUNDED,
  CLOSING_AS_REFUNDED,
  isClosing,
  PAYMENT_REJECTED,
} from "@/lib/plan-orders/problems";
import { PagedList } from "../paged-list";
import { OrderButtons } from "./order-buttons";
import {
  intervalLabel,
  orderSummary,
  planLabel,
  shortRef,
  statusLabel,
} from "./order-label";

export const revalidate = 0;

export const metadata = { title: "Plan orders" };

const RECENT = 200;

const STATUS_VARIANT: Record<string, "success" | "warning" | "muted"> = {
  pending: "muted",
  paid_claimed: "warning",
  confirmed: "warning",
  granted: "success",
  cancelled: "muted",
};

function ProblemLine({
  problem,
  open,
}: {
  problem: string | null;
  open: boolean;
}) {
  if (!problem) return null;
  if (open && isClosing(problem)) {
    return (
      <p className="text-xs text-destructive">
        Refunded, but the close did not finish. It will not be granted. Use
        Close as refunded to finish.
      </p>
    );
  }
  if (problem === CLOSED_AS_REFUNDED) {
    return <p className="text-xs text-muted-foreground">Closed as refunded.</p>;
  }
  if (problem === PAYMENT_REJECTED) {
    return (
      <p className="text-xs text-muted-foreground">
        Rejected, payment not found.
      </p>
    );
  }
  return (
    <p className="text-xs text-destructive">
      Needs attention: {isClosing(problem) ? CLOSING_AS_REFUNDED : problem}
    </p>
  );
}

function PaymentReference({ order }: { order: PlanOrder }) {
  const txId = order.paykitTransactionId;
  if (!txId) return null;
  const review = order.status === "paid_claimed" ? paykitReviewUrl(txId) : null;
  return (
    <div className="mt-1 text-xs text-muted-foreground">
      <p className="break-all">PayKit payment {txId}</p>
      {review ? (
        <>
          <Button asChild variant="link" className="min-h-11 px-0">
            <a href={review} target="_blank" rel="noreferrer">
              Review in PayKit
            </a>
          </Button>
          <p>
            Sign in to PayKit with the seller account. Declining there does not
            tell the vendor.
          </p>
        </>
      ) : null}
    </div>
  );
}

/** What an admin can do with one order. */
function orderActions(o: PlanOrder) {
  // An expired order has nothing left to do unless it was paid and mismatched.
  const expired = o.status === "expired" && isClosable(o);
  const open =
    expired || ["pending", "paid_claimed", "confirmed"].includes(o.status);
  const closing = open && isClosing(o.problem);
  const stuck = !closing && isStuckGrant(o);
  return {
    open,
    stuck,
    closeOnly: closing || expired,
    confirmable: !closing && o.status === "paid_claimed",
    rejectable: !closing && o.status === "paid_claimed",
    cancellable: !closing && o.status === "pending",
    // A live claim means a grant is running, except on an order part way
    // through a close, whose button must stay reachable.
    closable:
      closing ||
      (isClosable(o) && (o.status !== "confirmed" || !o.grantedAt || stuck)),
  };
}

export default async function PlanOrdersPage() {
  await requireMerqoTeam();
  if (!planOrdersEnabled()) notFound();
  const orders = await listRecentOrders(RECENT);
  const ids = [...new Set(orders.map((o) => o.vendorId))];
  const emails = new Map(
    await Promise.all(
      ids.map(
        async (id) => [id, await vendorEmail(id).catch(() => null)] as const,
      ),
    ),
  );

  return (
    <main className={`${ADMIN_MAIN} space-y-8`}>
      <PageHeader eyebrow="Admin" title="Plan orders">
        Vendor PayNow orders. When a vendor marks an order paid, check your bank
        app, then confirm it here to grant the plan.
        {orders.length >= RECENT ? ` Showing the latest ${RECENT} orders.` : ""}
      </PageHeader>

      {orders.length === 0 ? (
        <EmptyState size="compact" title="No plan orders yet." />
      ) : (
        // items-start: an error message grows one card without stretching its neighbour.
        <PagedList className="grid grid-cols-1 items-start gap-3 xl:grid-cols-2">
          {orders.map((o) => {
            const actions = orderActions(o);
            return (
              <ElevatedCard
                as="li"
                key={o.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
              >
                <div className="min-w-0 break-words">
                  <p className="font-medium">
                    {emails.get(o.vendorId) ?? o.vendorId} ·{" "}
                    {planLabel(o.planSlug)} ·{" "}
                    {intervalLabel(o.planSlug, o.interval)
                      ? `${intervalLabel(o.planSlug, o.interval)} · `
                      : ""}
                    {formatMoney(o.amountCents)}
                    {o.founder ? (
                      <Badge variant="outline" className="ml-2 font-normal">
                        Founder
                      </Badge>
                    ) : null}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                    <Badge variant={STATUS_VARIANT[o.status] ?? "muted"}>
                      {statusLabel(o.status)}
                    </Badge>
                    <span>
                      created {o.createdAt.slice(0, 10)}
                      {o.grantRef ? ` · grant ${shortRef(o.grantRef)}` : ""}
                      {o.grantedBy ? ` · granted by ${o.grantedBy}` : ""}
                    </span>
                  </p>
                  {actions.stuck ? (
                    <p className="text-xs text-destructive">
                      Paid, but the grant did not finish. Retry it.
                    </p>
                  ) : null}
                  <ProblemLine problem={o.problem} open={actions.open} />
                  <PaymentReference order={o} />
                </div>
                <OrderButtons
                  id={o.id}
                  order={orderSummary(
                    o.planSlug,
                    o.interval,
                    emails.get(o.vendorId) ?? o.vendorId,
                    o.amountCents,
                  )}
                  {...actions}
                />
              </ElevatedCard>
            );
          })}
        </PagedList>
      )}
    </main>
  );
}
