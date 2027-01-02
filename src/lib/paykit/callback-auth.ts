import { timingSafeEqual } from "node:crypto";

/** Constant-time check of the bearer PayKit sends with a payment callback. An
 *  unset secret rejects everything. */
export function paykitCallbackAuthorized(request: Request): boolean {
  const secret = process.env.PAYKIT_CALLBACK_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
