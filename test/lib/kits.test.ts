import { describe, it, expect } from "vitest";
import {
  KITS,
  KIT_STATUS_EXPLAINER,
  KIT_STATUS_LABEL,
  PRICING_LINE,
  WAITLISTABLE_SLUGS,
} from "@/lib/kits";

describe("kit family config", () => {
  it("has the five kits shown publicly", () => {
    expect(KITS.map((k) => k.slug)).toEqual([
      "qkit",
      "loopkit",
      "paykit",
      "stockkit",
      "printkit",
    ]);
  });

  it("lists only qkit as pilot-completed; the rest are early-access", () => {
    const byStatus = (s: string) =>
      KITS.filter((k) => k.status === s).map((k) => k.slug);
    expect(byStatus("pilot-completed")).toEqual(["qkit"]);
    expect(byStatus("early-access")).toEqual([
      "loopkit",
      "paykit",
      "stockkit",
      "printkit",
    ]);
  });

  it("labels and explains each status without any live signal", () => {
    expect(KIT_STATUS_LABEL).toEqual({
      "pilot-completed": "Pilot completed Sep 2026",
      "early-access": "Deployed",
    });
    expect(KIT_STATUS_EXPLAINER).toEqual({
      "pilot-completed": "Open for founding vendors",
      "early-access": "Early access",
    });
  });

  it("never publishes unreleased or retired kits", () => {
    const slugs = KITS.map((k) => k.slug);
    for (const gone of ["shopkit", "reachkit", "slotkit", "tapkit"]) {
      expect(slugs).not.toContain(gone);
    }
  });

  it("every kit has a link and a plain-language tagline", () => {
    for (const k of KITS) {
      expect(k.href).toBeTruthy();
      expect(k.tagline.length).toBeGreaterThan(10);
    }
  });

  it("only early-access kits are waitlistable", () => {
    expect(WAITLISTABLE_SLUGS).toEqual([
      "loopkit",
      "paykit",
      "stockkit",
      "printkit",
    ]);
  });

  it("states one pricing line with the charging date", () => {
    expect(PRICING_LINE).toBe(
      "Charging starts 1 January 2027. Free stays free.",
    );
    for (const k of KITS) {
      expect(k.features.join(" ")).not.toMatch(/pro tier|S\$|\$\d/i);
    }
  });

  it("has unique slugs", () => {
    const slugs = KITS.map((k) => k.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("every kit has a fuller description and at least 3 feature bullets", () => {
    for (const k of KITS) {
      expect(k.description.length).toBeGreaterThan(30);
      expect(k.features.length).toBeGreaterThanOrEqual(3);
      for (const f of k.features) expect(f.length).toBeGreaterThan(5);
    }
  });
});
