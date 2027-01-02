import { z } from "zod";

const TIMEOUT_MS = 10_000;

const checkoutSchema = z.object({
  transaction_id: z.string().uuid(),
  status: z.enum(["pending", "claimed", "confirmed"]),
  pay_url: z.string().url().optional(),
});

const lookupSchema = z.object({
  transaction_id: z.string().uuid(),
  status: z.enum(["pending", "claimed", "confirmed"]),
  amount_cents: z.number().int(),
  order_ref: z.string(),
  confirmed_at: z.string().nullable(),
});

export type PaykitCheckout = z.infer<typeof checkoutSchema>;
export type PaykitLookup = z.infer<typeof lookupSchema>;

export class PaykitError extends Error {}

function config(): { url: string; secret: string; ownerVendorId: string } {
  const url = process.env.PAYKIT_URL;
  const secret = process.env.PAYKIT_KIT_SECRET;
  const ownerVendorId = process.env.PAYKIT_OWNER_VENDOR_ID;
  if (!url || !secret || !ownerVendorId) {
    throw new PaykitError("PayKit is not configured");
  }
  return {
    url: url.endsWith("/") ? url.slice(0, -1) : url,
    secret,
    ownerVendorId,
  };
}

async function call(
  path: string,
  init: { method: string; body?: string },
): Promise<Response> {
  const { url, secret } = config();
  try {
    return await fetch(`${url}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new PaykitError("PayKit unreachable");
  }
}

/** Create, or replay, the checkout for an order; paykit is idempotent on the
 *  order reference. The seller is the owner's paykit vendor. */
export async function createCheckout(input: {
  orderRef: string;
  amountCents: number;
  returnUrl: string;
  title: string;
}): Promise<PaykitCheckout> {
  const res = await call("/api/v1/checkout", {
    method: "POST",
    body: JSON.stringify({
      vendor_id: config().ownerVendorId,
      order_ref: input.orderRef,
      amount_cents: input.amountCents,
      return_url: input.returnUrl,
      title: input.title,
    }),
  });
  if (!res.ok) throw new PaykitError(`PayKit checkout ${res.status}`);
  const parsed = checkoutSchema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new PaykitError("PayKit checkout shape");
  return parsed.data;
}

/** Confirm a claimed payment, the only confirm path for kit-created
 *  transactions. paykit is idempotent; null when it has no such transaction
 *  for this kit. */
export async function confirmCheckout(
  transactionId: string,
): Promise<PaykitLookup | null> {
  const res = await call(
    `/api/v1/checkout/${encodeURIComponent(transactionId)}/confirm`,
    { method: "POST" },
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new PaykitError(`PayKit confirm ${res.status}`);
  const parsed = lookupSchema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new PaykitError("PayKit confirm shape");
  return parsed.data;
}

/** Withdraw a claimed payment. PayKit leaves a confirmed one as it is and
 *  says so in the returned status. */
export async function unclaimCheckout(
  transactionId: string,
): Promise<PaykitLookup> {
  const res = await call(
    `/api/v1/checkout/${encodeURIComponent(transactionId)}/unclaim`,
    { method: "POST" },
  );
  if (!res.ok) throw new PaykitError(`PayKit unclaim ${res.status}`);
  const parsed = lookupSchema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new PaykitError("PayKit unclaim shape");
  return parsed.data;
}

/** PayKit's page where the seller reviews one payment; null when PayKit is not
 *  configured or its address is malformed, so the page still renders. */
export function paykitReviewUrl(transactionId: string): string | null {
  const url = process.env.PAYKIT_URL;
  if (!url) return null;
  const path = `dashboard/confirm/${encodeURIComponent(transactionId)}`;
  const base = url.endsWith("/") ? url : `${url}/`;
  return URL.canParse(path, base) ? new URL(path, base).toString() : null;
}

/** The order's current paykit status, or null when paykit has no such order. */
export async function lookupCheckout(
  orderRef: string,
): Promise<PaykitLookup | null> {
  const res = await call(
    `/api/v1/checkout?order_ref=${encodeURIComponent(orderRef)}`,
    { method: "GET" },
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new PaykitError(`PayKit lookup ${res.status}`);
  const parsed = lookupSchema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new PaykitError("PayKit lookup shape");
  return parsed.data;
}
