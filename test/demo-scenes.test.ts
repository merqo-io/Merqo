import { describe, expect, it } from "vitest";
import {
  SCENES,
  formatSceneList,
  hasEmDash,
  parseArgs,
  resolveScene,
  sceneCaptionTexts,
  wrapCaption,
} from "../scripts/demo/scenes.mjs";
import {
  SINGLE,
  SPLIT,
  buildAudioGraph,
  buildVideoGraph,
  captionItems,
  ffEscapePath,
  panelSize,
  panelX,
} from "../scripts/demo/filters.mjs";
import { BRAND } from "../scripts/demo/brand.mjs";
import {
  assertLocalDockerTarget,
  assertLoopback,
  localDemoDbUrl,
} from "../scripts/demo/base-url.mjs";

describe("demo scene registry", () => {
  it("has unique names and the one-account scene", () => {
    const names = SCENES.map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain("one-account");
  });

  it.each(SCENES.map((s) => [s.name, s] as const))(
    "%s has no em dash and no over-long caption",
    (_name, scene) => {
      for (const text of sceneCaptionTexts(scene)) {
        expect(hasEmDash(text), text).toBe(false);
        expect(text.length, text).toBeLessThanOrEqual(40);
      }
    },
  );

  it("masks prices in every scene, since the pilot is free", () => {
    for (const scene of SCENES) expect(scene.maskPrices, scene.name).toBe(true);
  });

  it("detects an em dash", () => {
    expect(hasEmDash("a — b")).toBe(true);
    expect(hasEmDash("a - b")).toBe(false);
  });

  it("detects an en dash", () => {
    expect(hasEmDash("a – b")).toBe(true);
  });

  it("keeps the brand outro line free of an em dash", () => {
    expect(hasEmDash(BRAND.outroLine)).toBe(false);
  });
});

describe("demo CLI arguments", () => {
  it("defaults to one-account", () => {
    expect(parseArgs([]).scene).toBe("one-account");
  });

  it("reads --scene in both forms", () => {
    expect(parseArgs(["--scene", "status"]).scene).toBe("status");
    expect(parseArgs(["--scene=batch"]).scene).toBe("batch");
  });

  it("flags --list and bad input", () => {
    expect(parseArgs(["--list"]).list).toBe(true);
    expect(parseArgs(["--scene"]).error).toMatch(/needs a name/);
    expect(parseArgs(["--nope"]).error).toMatch(/Unknown argument/);
  });

  it("rejects an unknown scene with the list of scenes", () => {
    const err = resolveScene("nope");
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toContain(formatSceneList());
    expect(resolveScene("one-account")).toMatchObject({ name: "one-account" });
  });
});

describe("caption wrapping", () => {
  it("wraps at the limit and keeps long words whole", () => {
    expect(wrapCaption("Your customers order. You just make.", 24)).toEqual([
      "Your customers order.",
      "You just make.",
    ]);
    expect(wrapCaption("Grab takes 30%. We take 0.", 22)).toEqual([
      "Grab takes 30%.",
      "We take 0.",
    ]);
    expect(wrapCaption("supercalifragilistic", 5)).toEqual([
      "supercalifragilistic",
    ]);
  });
});

describe("compose filtergraph", () => {
  const meta = {
    hook: "Grab takes 30%. We take 0.",
    steps: [
      { caption: 'Customer pays: it\'s "done"', startMs: 1000, endMs: 3000 },
    ],
  };
  const viewport = { width: 390, height: 844 };

  it("refuses a path with a single quote", () => {
    expect(() => ffEscapePath("C:\\Users\\O'Neil\\f.ttf")).toThrow(
      /single quote/,
    );
  });

  it("escapes Windows paths for filter options", () => {
    expect(ffEscapePath("C:\\a b\\f.txt")).toBe("C\\:/a b/f.txt");
  });

  it("lays two panels inside the 1080px canvas", () => {
    const outer = SPLIT.panelW + SPLIT.border * 2;
    expect(panelX(1) + outer + SPLIT.margin).toBe(1080);
    expect(panelSize(viewport)).toEqual({ w: 500, h: 1082 });
  });

  it("clears a caption before the next one starts", () => {
    const items = captionItems(meta, 10);
    const step = items.find((i) => i.text.startsWith("Customer"));
    expect(step?.end).toBeLessThan(3);
    expect(items.some((i) => i.start === 0 && i.end === 10)).toBe(true);
  });

  it("builds a split graph that offsets the late recording", () => {
    const items = captionItems(meta, 10);
    const graph = buildVideoGraph({
      mode: "split",
      videos: [
        { role: "customer", startMs: 0, viewport },
        { role: "vendor", startMs: 2500, viewport },
      ],
      items,
      textPaths: items.map((_, i) => `/tmp/c${i}.txt`),
      fontPath: "/f.ttf",
      durS: 10,
      outroS: 2.8,
    }).join(";");
    expect(graph).toContain("[0:v]");
    expect(graph).toContain("[1:v]");
    expect(graph).toContain("tpad=start_mode=clone:start_duration=2.80");
    expect(graph).toContain("tpad=start_mode=clone:start_duration=0.30");
    expect(graph).toContain(`overlay=x=${panelX(0)}:y=${SPLIT.top}`);
    expect(graph).toContain(`overlay=x=${panelX(1)}:y=${SPLIT.top}`);
    expect(graph).toContain("s=1080x1920");
    expect(graph).toContain("[v]");
  });

  it("keeps a single recording in its own band clear of the captions", () => {
    const items = captionItems({ ...meta, mode: "single" }, 10);
    const graph = buildVideoGraph({
      mode: "single",
      videos: [{ role: "main", startMs: 0, viewport }],
      items,
      textPaths: items.map((_, i) => `/tmp/c${i}.txt`),
      fontPath: "/f.ttf",
      durS: 10,
      outroS: 2.8,
    }).join(";");
    expect(graph).toContain(`:(ow-iw)/2:${SINGLE.top}:`);
    const step = items.find((i) => i.text.startsWith("Customer"));
    expect(step?.y).toBeGreaterThanOrEqual(SINGLE.top + SINGLE.h);
  });

  it("drops the warm-up up to the settled mark and keeps frames aligned", () => {
    const items = captionItems(meta, 10);
    const graph = buildVideoGraph({
      mode: "split",
      videos: [
        { role: "customer", startMs: 100, readyMs: 2100, viewport },
        { role: "vendor", startMs: 700, viewport },
      ],
      items,
      textPaths: items.map((_, i) => `/tmp/c${i}.txt`),
      fontPath: "/f.ttf",
      durS: 10,
      outroS: 2.8,
    }).join(";");
    expect(graph).toContain(
      "trim=start=2.00,setpts=PTS-STARTPTS,tpad=start_mode=clone:start_duration=2.10",
    );
    expect(graph).toContain(
      "trim=start=0.30,setpts=PTS-STARTPTS,tpad=start_mode=clone:start_duration=1.00",
    );
  });

  it("ends on the merqo wordmark and outro line", () => {
    const graph = buildVideoGraph({
      mode: "single",
      videos: [{ role: "main", startMs: 0, viewport }],
      items: [],
      textPaths: [],
      fontPath: "/f.ttf",
      durS: 10,
      outroS: 2.8,
    }).join(";");
    expect(graph).toContain(`text='${BRAND.wordmark}'`);
    expect(graph).toContain(`text='${BRAND.outroLine}'`);
  });

  it("leaves out the chime when a scene has no pop moment", () => {
    const graph = buildAudioGraph({ popSec: null, totalS: 12 }).join(";");
    expect(graph).not.toContain("sine=");
    expect(graph).toContain("[a]");
  });

  it("places the chime at the pop time", () => {
    const graph = buildAudioGraph({ popSec: 4, totalS: 12 }).join(";");
    expect(graph).toContain("adelay=4000|4000");
    expect(graph).toContain("[a]");
  });
});

describe("demo database guard", () => {
  it("accepts a loopback Postgres only", () => {
    expect(
      localDemoDbUrl("postgresql://postgres:x@127.0.0.1:54322/postgres"),
    ).toBeTruthy();
    expect(() =>
      localDemoDbUrl("postgresql://u:p@db.example.com/postgres"),
    ).toThrow();
    expect(() => localDemoDbUrl("http://localhost:3000")).toThrow();
    expect(() => localDemoDbUrl(undefined)).toThrow();
  });

  it.each([
    "postgresql://u:p@localhost/postgres?host=db.example.com",
    "postgresql://u:p@localhost/postgres?hostaddr=203.0.113.5",
    "postgresql://u:p@localhost/postgres?service=prod",
    "postgresql://u:p@/postgres?host=db.example.com",
    "postgresql:///postgres",
  ])("rejects a redirecting or hostless url %s", (url) => {
    expect(() => localDemoDbUrl(url)).toThrow();
  });
});

describe("docker fallback guard", () => {
  const ok = { container: "supabase_db_merqo" };

  it("accepts a local Supabase database container", () => {
    expect(assertLocalDockerTarget(ok)).toBe("supabase_db_merqo");
  });

  it("refuses a set DOCKER_HOST", () => {
    expect(() =>
      assertLocalDockerTarget({ ...ok, dockerHost: "tcp://10.0.0.5:2375" }),
    ).toThrow(/DOCKER_HOST/);
  });

  it("refuses a non-default docker context", () => {
    expect(() =>
      assertLocalDockerTarget({ ...ok, contextName: "prod-remote" }),
    ).toThrow(/docker context/);
  });

  it.each(["postgres", "supabase_db_", "supabase_db_X", "x; supabase_db_a"])(
    "refuses container %s",
    (container) => {
      expect(() => assertLocalDockerTarget({ container })).toThrow(
        /supabase_db_/,
      );
    },
  );

  it("refuses a missing container name", () => {
    expect(() => assertLocalDockerTarget({ container: undefined })).toThrow();
  });
});

describe("page host guard", () => {
  it("allows loopback pages and rejects others", () => {
    expect(assertLoopback("http://127.0.0.1:4319/pay/tx?k=mock")).toBe(
      "http://127.0.0.1:4319",
    );
    expect(assertLoopback("http://localhost:3000/x")).toBe(
      "http://localhost:3000",
    );
    expect(() => assertLoopback("https://pay.example.com/pay/1")).toThrow(
      /loopback/,
    );
  });
});
