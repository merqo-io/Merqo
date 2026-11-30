import { getBillingOpensAt } from "./billing-config";
import { founderCloseDate, founderClosedByDate } from "./founder";
import { FOUNDER_CAP, countFounders } from "./store";

export interface FounderOffer {
  cap: number;
  spotsLeft: number;
  /** Null until billing has an open date. */
  closesAt: Date | null;
  closedByDate: boolean;
  open: boolean;
  opensAt: string | null;
}

/**
 * The live Founders offer. The one place the cap and the date window combine,
 * shared by the admin billing page and the public plan catalog so they cannot
 * disagree. Server-only (service client).
 */
export async function loadFounderOffer(nowMs: number): Promise<FounderOffer> {
  const [opensAt, founders] = await Promise.all([
    getBillingOpensAt(),
    countFounders(),
  ]);
  const closedByDate = founderClosedByDate(opensAt, nowMs);
  const spotsLeft = closedByDate ? 0 : Math.max(0, FOUNDER_CAP - founders);
  return {
    cap: FOUNDER_CAP,
    spotsLeft,
    closesAt: founderCloseDate(opensAt),
    closedByDate,
    open: !closedByDate && spotsLeft > 0,
    opensAt,
  };
}
