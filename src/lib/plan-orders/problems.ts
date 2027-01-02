/** `plan_orders.problem` texts that queries and state changes depend on. */

export const PAID_AFTER_CANCEL =
  "paid after it was cancelled, refund or grant by hand";

/** An admin refunded a confirmed order by hand and closed it. The order is
 *  finished: it is never granted or checked for a payment again. */
export const CLOSED_AS_REFUNDED = "closed as refunded";

/** Staff found no money for a payment the vendor claimed, and cancelled the
 *  order. */
export const PAYMENT_REJECTED = "payment not found, rejected by staff";

/** Starts the problem of a paid order that has not been granted. Gaining it is
 *  what alerts the founder, and a grant removes it; any other problem is a
 *  note that outlives the grant. */
export const NOT_GRANTED = "not granted: ";

/** Starts the problem of a paid order whose PayKit record disagrees with it,
 *  which lets an admin close it without the order being confirmed. */
export const PAYKIT_MISMATCH = `${NOT_GRANTED}PayKit `;

/** Ends a problem whose founder alert did not send, so the next run that meets
 *  it sends again. */
export const ALERT_NOT_SENT = " (alert not sent)";

/** Starts the problem of an order an admin has refunded and is closing. It is
 *  never granted while it carries this, and no other note replaces it. */
export const CLOSING_AS_REFUNDED = "closing as refunded";

const WAS = ", was: ";
const MARKER_HEAD = /^closing as refunded(?: \[[0-9a-f]+\])?(?:, was: )?/;

export function isClosing(problem: string | null): boolean {
  return problem?.startsWith(CLOSING_AS_REFUNDED) ?? false;
}

/** A marker unique to one close attempt, so an attempt only ever removes its
 *  own. It carries the problem it replaces, so a refused close can restore it
 *  even after the run that wrote the marker died. */
export function closingMarker(previous: string | null): string {
  const token = crypto.randomUUID().slice(0, 8);
  const head = `${CLOSING_AS_REFUNDED} [${token}]`;
  return previous ? `${head}${WAS}${previous}` : head;
}

export function problemBeforeClosing(marker: string): string | null {
  return marker.replace(MARKER_HEAD, "") || null;
}
