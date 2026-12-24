import { z } from "zod";
import { KIT_ROUTE_MAX } from "@/lib/kit-route-limits";

function isMerqoHttpsUrl(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return (
    url.protocol === "https:" &&
    url.username === "" &&
    url.password === "" &&
    (url.hostname === "merqo.io" || url.hostname.endsWith(".merqo.io"))
  );
}

/**
 * Inline URL button that may only open an https page on merqo.io or one of
 * its subdomains, so a leaked bearer secret cannot send vendors elsewhere.
 */
export const merqoButtonSchema = z.object({
  text: z.string().min(1).max(KIT_ROUTE_MAX.buttonText),
  url: z
    .string()
    .max(KIT_ROUTE_MAX.buttonUrl)
    .refine(isMerqoHttpsUrl, "button.url must be an https merqo.io URL")
    // Telegram gets the URL as parsed here, so a client that reads odd input
    // (backslashes, for one) differently cannot reach another host.
    .transform((value) => new URL(value).href),
});
