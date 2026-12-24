import { NextResponse } from "next/server";
import { z } from "zod";
import { guardBearerRoute } from "@/lib/bearer-guard";
import { createServiceClient } from "@/lib/supabase/server";

export const revalidate = 0;

const bodySchema = z.object({
  vendor_id: z.uuid(),
});

/**
 * Read-only check of whether a vendor has connected Telegram, so a kit can
 * show the connected state before it relies on `notify-vendor`. Only a
 * boolean leaves this route, never the chat id.
 */
export async function POST(request: Request): Promise<Response> {
  const rejected = await guardBearerRoute(request, "vendor-connect-status");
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
    .from("vendor_telegram")
    .select("vendor_id")
    .eq("vendor_id", parsed.data.vendor_id)
    .maybeSingle();
  if (error) {
    console.error("vendor-connect-status: lookup failed", error.message);
    return NextResponse.json(
      { error: "Could not check status" },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true, linked: data !== null });
}
