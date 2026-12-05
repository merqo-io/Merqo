import { NextResponse } from "next/server";
import { z } from "zod";
import { KIT_ROUTE_MAX } from "@/lib/kit-route-limits";
import { guardBearerRoute } from "@/lib/bearer-guard";
import { createServiceClient } from "@/lib/supabase/server";

export const revalidate = 0;

const bodySchema = z.object({
  vendor_id: z.uuid(),
  notify_ref: z.string().min(1).max(KIT_ROUTE_MAX.notifyRef),
});

/**
 * Read-only check of whether a customer has completed the Telegram connect
 * round for a `notify_ref`. A plain select, never the claim RPC: claiming
 * clears `pending_notify_ref`, which would break the later ready alert.
 * Only a boolean leaves this route, never chat ids or customer data.
 */
export async function POST(request: Request): Promise<Response> {
  const rejected = await guardBearerRoute(request, "customer-connect-status");
  if (rejected) return rejected;

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request body" },
      { status: 400 },
    );
  }

  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("customers")
    .select("id")
    .eq("vendor_id", parsed.data.vendor_id)
    .eq("pending_notify_ref", parsed.data.notify_ref)
    .not("telegram_chat_id", "is", null)
    .limit(1);
  if (error) {
    console.error("customer-connect-status: select failed", error.message);
    return NextResponse.json(
      { error: "Could not check status" },
      { status: 500 },
    );
  }

  return NextResponse.json({ connected: (data ?? []).length > 0 });
}
