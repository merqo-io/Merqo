import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(
  new URL("../../supabase/migrations/", import.meta.url),
);

// 0029 is the only historical caller; 0054 drops it. Any new net.http_ call
// would route a secret through pg_net's PUBLIC-readable queue tables.
const ALLOWED = new Set(["0029_founder_telegram_alerts.sql"]);

describe("pg_net usage in migrations", () => {
  it("no migration other than 0029 calls net.http_", () => {
    const offenders = readdirSync(dir)
      .filter((f) => f.endsWith(".sql") && !ALLOWED.has(f))
      .filter((f) => /net\s*\.\s*http_/i.test(readFileSync(dir + f, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("0054 drops the 0029 triggers and functions", () => {
    const sql = readFileSync(
      dir + "0054_drop_founder_pg_net_alerts.sql",
      "utf8",
    );
    for (const t of [
      "support_messages_notify_founder",
      "vendor_feedback_notify_founder",
      "feedback_notify_founder",
    ])
      expect(sql).toContain(`drop trigger if exists ${t}`);
    expect(sql).toContain(
      "drop function if exists merqo.notify_founder_telegram(text)",
    );
  });
});
