import { z } from "zod";

/** This site's configured origin, or null when unset or malformed. */
export function planOrdersOrigin(): string | null {
  const parsed = z
    .string()
    .url()
    .safeParse(process.env.PLAN_ORDERS_RETURN_ORIGIN);
  return parsed.success ? new URL(parsed.data).origin : null;
}
