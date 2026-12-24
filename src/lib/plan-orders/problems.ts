/** `plan_orders.problem` texts that queries and state changes depend on. */

export const PAID_AFTER_CANCEL =
  "paid after it was cancelled, refund or grant by hand";

/** An admin refunded a confirmed order by hand and closed it. The order is
 *  finished: it is never granted or checked for a payment again. */
export const CLOSED_AS_REFUNDED = "closed as refunded";

/** Starts the problem of a paid order that has not been granted. Gaining it is
 *  what alerts the founder, and a grant removes it; any other problem is a
 *  note that outlives the grant. */
export const NOT_GRANTED = "not granted: ";
