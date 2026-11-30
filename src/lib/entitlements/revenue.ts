import { dollarsToCents as sharedDollarsToCents, sgDayKey } from "@merqo/ui";

const STRICT_DOLLARS = /^\d+(?:\.\d{1,2})?$/;

export const NEAR_CAP_PERCENT = 80;
export const MAX_AMOUNT_CENTS = 2_147_483_647;

export type CapStatus = "none" | "under" | "near" | "over";

export interface CapSummary {
  status: CapStatus;
  percentUsed: number | null;
  remainingCents: number | null;
}

/** Compares in integer cents so 79.99% never rounds up to "Near cap". */
export function capSummary(
  totalCents: number,
  capCents: number | null,
): CapSummary {
  if (capCents === null) {
    return { status: "none", percentUsed: null, remainingCents: null };
  }
  const percentUsed = (totalCents / capCents) * 100;
  let status: CapStatus = "under";
  if (totalCents >= capCents) status = "over";
  else if (totalCents * 100 >= capCents * NEAR_CAP_PERCENT) status = "near";
  return {
    status,
    percentUsed,
    remainingCents: Math.max(0, capCents - totalCents),
  };
}

/** Whole or two-decimal dollars as integer cents, or null when it is not money. */
export function dollarsToCents(input: string): number | null {
  // The shared parser also takes ".5" and thousands separators; payment forms
  // only accept whole or two-decimal dollars.
  const trimmed = input.trim();
  if (!STRICT_DOLLARS.test(trimmed)) return null;
  return sharedDollarsToCents(trimmed);
}

/** The stored window start, or 1 January of the current Singapore year. */
export function windowStart(stored: string | null, nowMs: number): string {
  return stored ?? `${sgDayKey(nowMs).slice(0, 4)}-01-01`;
}
