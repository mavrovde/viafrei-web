/**
 * The boot warm-up of the sitemaps (`lib/sitemap-warm.ts`) and the readiness it gates (`/healthz`): a fresh process
 * is not ready until every de and en file that reads the API's lists was tried, or its bounded time is up (then ready
 * anyway, logged once); and a verified crawler's read of a background list reads in the first lane (`storedLane`),
 * not behind every card read.
 */
import { clearSiteApiCache } from "../src/home/from-api.js";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { APIContext } from "astro";
import { createApiLimiter, storedLane } from "../src/api/cache.js";
import { withAgentClass } from "../src/lib/agent-class.js";
import { readEnv } from "../src/lib/env.js";
import { setLogSink } from "../src/lib/log.js";
import { pageKey, preloadPages, type PreloadResult } from "../src/lib/page-preload.js";
import { boundKey } from "../src/lib/log-mask.js";
import { SETTING_SPECS, readSettings } from "../src/lib/settings.js";
import { SITEMAP_FILE_KINDS, sitemapFile, sitemapFileKey, type SitemapFileKind } from "../src/lib/sitemap-files.js";
import { clearHeldSitemaps, heldSitemaps } from "../src/lib/sitemap-held.js";
import { clearHeldExits } from "../src/lib/exit-list.js";
import { clearHeldRoads } from "../src/lib/road-list.js";
import { clearSitemapApiCache } from "../src/lib/sitemap-api.js";
import { SITEMAP_WARM_READY_MS, clearSitemapWarm, warmReady, warmSitemaps, type SitemapBuild } from "../src/lib/sitemap-warm.js";
import { GET as healthz } from "../src/pages/healthz.js";
import { GET as placesRoute } from "../src/pages/sitemap-places-[lang].xml.js";
import { GET as motorwaysRoute } from "../src/pages/sitemap-motorways-[lang].xml.js";
import { GET as exitsRoute } from "../src/pages/sitemap-exits-[lang].xml.js";
import { GET as stationsRoute } from "../src/pages/sitemap-stations-[lang].xml.js";
import { GET as roadsRoute } from "../src/pages/sitemap-roads-[lang].xml.js";
import { GET as statesRoute } from "../src/pages/sitemap-states-[lang].xml.js";
import { SITEMAP_PART_KINDS, SITEMAP_LANGS } from "../src/site/sitemaps.js";
import type { Lang } from "../src/site/pages.js";
import { STATES } from "../src/site/states.js";

const API = "http://127.0.0.1:9";
let lines: string[] = [];
let restoreLog: (() => void) | undefined;
beforeEach(() => {
  clearSitemapWarm();
  lines = [];
  restoreLog = setLogSink((l) => lines.push(l));
});
afterEach(() => {
  restoreLog?.();
  clearSitemapWarm();
  clearHeldSitemaps();
  clearHeldExits();
  clearHeldRoads();
  clearSitemapApiCache();
  clearSiteApiCache();
});

/** The page modules' preload, stubbed: these cases are about the sitemaps (the preload's own cases are below). */
const NO_PRELOAD = (): Promise<PreloadResult> => Promise.resolve({ loaded: 0, failed: 0, failures: [] });
/** The parted kinds' builds, answered at once (their own tests are `sitemaps-parts.test.ts`). */
const PARTED: string[] = [];
const NO_PARTED = (kind: string, lang: string): Promise<{ files: number; held: number }> => {
  PARTED.push(`${kind}-${lang}`);
  return Promise.resolve({ files: 2, held: 2 });
};
const kinds = (): string[] => lines.map((l) => (JSON.parse(l) as { kind: string }).kind);
/** Lets the warm-up's chain of awaited builds run to its end. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 300; i++) await Promise.resolve();
};
/** A build that answers each file when the test lets it. */
function gatedBuild(status = 200): { readonly build: SitemapBuild; readonly calls: string[]; readonly release: () => void } {
  const calls: string[] = [];
  let open: () => void = () => undefined;
  const gate = new Promise<void>((r) => {
    open = r;
  });
  const build: SitemapBuild = async (kind, lang) => {
    calls.push(`${kind}-${lang}`);
    await gate;
    return new Response(null, { status });
  };
  return { build, calls, release: () => open() };
}

describe("the warm-up gate", () => {
  it("is not ready before it started", () => {
    expect(warmReady()).toBe(false);
  });

  it("is not ready while a file is being built, and ready once every file was tried", async () => {
    const g = gatedBuild();
    warmSitemaps(API, { preload: NO_PRELOAD, buildParted: NO_PARTED, build: g.build, now: () => 0 });
    await settle();
    expect(warmReady()).toBe(false);
    g.release();
    await settle();
    expect(warmReady()).toBe(true);
    // every API-read language file, one after the other, each language of a kind after its first
    expect(g.calls).toEqual(SITEMAP_FILE_KINDS.flatMap((k) => SITEMAP_LANGS.map((l) => `${k}-${l}`)));
    const done = lines.map((l) => JSON.parse(l) as { kind: string; level: number; count?: number; key?: string }).find((l) => l.kind === "sitemap_warm");
    // then each served parted kind (charging, fuel since the owner ruling 2026-12-21, stops) in de and en: its index and every part, two files each here
    expect(PARTED.slice(-6)).toEqual(SITEMAP_PART_KINDS.flatMap((k) => SITEMAP_LANGS.map((l) => `${k}-${l}`)));
    expect(done).toMatchObject({ level: 30, count: 12 + 2 * 6, key: "sitemaps" });
  });

  it("a parted build that throws is logged with its kind index, and counted as a file not built", async () => {
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- the parted build's non-Error branch is a case under test
    warmSitemaps(API, { preload: NO_PRELOAD, build: () => Promise.resolve(new Response("", { status: 200 })), buildParted: (kind, lang) => (kind === "charging" && lang === "en" ? Promise.reject(new Error("boom")) : kind === "stops" ? Promise.reject("not an error") : NO_PARTED(kind, lang)) });
    await vi.waitFor(() => expect(warmReady()).toBe(true));
    const parsed = lines.map((l) => JSON.parse(l) as { kind: string; level: number; count?: number; key?: string; msg?: string });
    expect(parsed.filter((l) => l.kind === "sitemap_warm_failed").map((l) => l.key)).toEqual(["sitemap-charging-en", "sitemap-stops-de", "sitemap-stops-en"]);
    expect(parsed.find((l) => l.kind === "sitemap_warm")).toMatchObject({ level: 40, count: 12 + 2 * 3 }); // charging de, fuel de and en built
  });

  it("starts once per API origin", async () => {
    const g = gatedBuild();
    warmSitemaps(API, { preload: NO_PRELOAD, buildParted: NO_PARTED, build: g.build });
    warmSitemaps(API, { preload: NO_PRELOAD, buildParted: NO_PARTED, build: g.build });
    await settle();
    expect(g.calls).toHaveLength(1);
    g.release();
    await settle();
    expect(g.calls).toHaveLength(SITEMAP_FILE_KINDS.length * SITEMAP_LANGS.length);
  });

  it("a file without a list (an API that has just started: a 503) is tried again after a pause, the others are not; ready once it is built", async () => {
    let t = 0;
    const calls: string[] = [];
    const pauses: number[] = [];
    let roadsReady = false;
    let resume = (): void => undefined;
    const build: SitemapBuild = (kind, lang) => (calls.push(`${kind}-${lang}`), Promise.resolve(new Response(null, { status: kind === "roads" && !roadsReady ? 503 : 200 })));
    const buildParted = (kind: string, lang: string) => (calls.push(`${kind}-${lang}`), Promise.resolve({ files: 2, held: kind === "stops" && !roadsReady ? 1 : 2 }));
    warmSitemaps(API, { preload: NO_PRELOAD, build, buildParted, now: () => t, readyMs: 30_000, retryMs: 2000, sleep: (ms) => (pauses.push(ms), new Promise((r) => (resume = r))) });
    await settle();
    const first = calls.splice(0);
    expect(first).toHaveLength(new Set(first).size);
    expect([warmReady(), pauses]).toEqual([false, [2000]]);
    t = 2000;
    resume();
    await settle();
    expect(calls.splice(0)).toEqual(["roads-de", "roads-en", "stops-de", "stops-en"]);
    expect(warmReady()).toBe(false);
    roadsReady = true;
    resume();
    await settle();
    expect(calls).toEqual(["roads-de", "roads-en", "stops-de", "stops-en"]);
    expect(warmReady()).toBe(true);
    const done = lines.map((l) => JSON.parse(l) as { kind: string; level: number; count?: number }).filter((l) => l.kind === "sitemap_warm");
    expect(done).toEqual([expect.objectContaining({ level: 30, count: 12 + 2 * 6 })]);
  });

  it("no try starts that the time to be ready would cut: the process is ready with what was built (the API refusing: a 503 each), logged at warn", async () => {
    const g = gatedBuild(503);
    let t = 0;
    const sleep = (ms: number): Promise<void> => ((t += ms), Promise.resolve());
    warmSitemaps(API, { preload: NO_PRELOAD, buildParted: () => Promise.resolve({ files: 1, held: 0 }), build: g.build, now: () => t, readyMs: 5000, retryMs: 2000, sleep });
    g.release();
    for (let i = 0; i < 5; i++) await settle();
    expect([t, g.calls.length]).toEqual([4000, 3 * SITEMAP_FILE_KINDS.length * SITEMAP_LANGS.length]);
    expect(warmReady()).toBe(true);
    const done = lines.map((l) => JSON.parse(l) as { kind: string; level: number; count?: number }).find((l) => l.kind === "sitemap_warm");
    expect(done).toMatchObject({ level: 40, count: 0 });
  });

  it("a build that throws is logged with its file, and the others are still built", async () => {
    const calls: string[] = [];
    const build: SitemapBuild = (kind: SitemapFileKind, lang: Lang) => {
      calls.push(`${kind}-${lang}`);
      if (kind === "roads" && lang === "de") return Promise.reject(new Error("boom"));
      if (kind === "states" && lang === "en") return Promise.reject(new Error(""));
      return Promise.resolve(new Response("x"));
    };
    warmSitemaps(API, { preload: NO_PRELOAD, buildParted: NO_PARTED, build });
    await settle();
    expect(calls).toHaveLength(12);
    expect(warmReady()).toBe(true);
    const failed = lines.map((l) => JSON.parse(l) as { kind: string; key?: string }).filter((l) => l.kind === "sitemap_warm_failed");
    expect(failed.map((f) => f.key)).toEqual(["sitemap-roads-de", "sitemap-states-en"]);
    expect(kinds()).toContain("sitemap_warm");
  });

  it("a build that throws a non-Error is logged too", async () => {
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- the non-Error branch is the case under test
    const build: SitemapBuild = () => Promise.reject("not an error");
    warmSitemaps(API, { preload: NO_PRELOAD, buildParted: NO_PARTED, build });
    await settle();
    expect(lines.filter((l) => l.includes("sitemap_warm_failed"))).toHaveLength(12);
  });

  it("past its time the process is ready anyway, and says so once", async () => {
    let t = 0;
    const g = gatedBuild();
    warmSitemaps(API, { preload: NO_PRELOAD, buildParted: NO_PARTED, build: g.build, now: () => t, readyMs: 1000 });
    await settle();
    t = 999;
    expect(warmReady()).toBe(false);
    t = 1000;
    expect(warmReady()).toBe(true);
    expect(warmReady()).toBe(true);
    expect(kinds().filter((k) => k === "sitemap_warm_timeout")).toHaveLength(1);
    g.release();
    await settle();
    expect(warmReady()).toBe(true);
  });

  it("its default time is the validated setting, 30 s within 3 s and 120 s", () => {
    expect(SITEMAP_WARM_READY_MS).toBe(30_000);
    const spec = SETTING_SPECS.sitemapWarmReadyMs;
    expect([spec.def, spec.min, spec.max]).toEqual([30_000, 3000, 120_000]);
    expect(readSettings({ WEB_SITEMAP_WARM_READY_MS: "5000" }).sitemapWarmReadyMs).toBe(5000);
    expect(() => readSettings({ WEB_SITEMAP_WARM_READY_MS: "2999" })).toThrow(/WEB_SITEMAP_WARM_READY_MS/u);
    expect(() => readSettings({ WEB_SITEMAP_WARM_READY_MS: "120001" })).toThrow(/WEB_SITEMAP_WARM_READY_MS/u);
  });
});

describe("/healthz is the readiness", () => {
  const call = (): Promise<Response> => Promise.resolve(healthz({} as APIContext));

  it("answers 503 warming while the warm-up runs, then 200 ok", async () => {
    const g = gatedBuild();
    // the probe's call starts nothing new: the warm-up of this origin already runs (the origin the probe reads, `readEnv`:
    // the unset variable's default too, which a laptop without VIAFREI_API_URL runs on)
    warmSitemaps(readEnv().apiUrl, { preload: NO_PRELOAD, buildParted: NO_PARTED, build: g.build });
    const before = await call();
    expect(before.status).toBe(503);
    expect(await before.text()).toBe('{"status":"warming"}');
    expect(before.headers.get("cache-control")).toBe("no-store");
    g.release();
    await settle();
    const after = await call();
    expect(after.status).toBe(200);
    expect(await after.text()).toBe('{"status":"ok"}');
  });

  it("the first probe starts the warm-up itself", async () => {
    let t = 0;
    const real = Date.now;
    Date.now = () => t; // the warm-up keeps the clock it started with
    const first = await call();
    Date.now = real;
    expect(first.status).toBe(503);
    expect(warmReady()).toBe(false);
    // no API answers here, so its files are tried again until its time is up; a probe after that is ready
    t = SITEMAP_WARM_READY_MS;
    expect((await call()).status).toBe(200);
    expect(warmReady()).toBe(true);
    // and no further try starts
    await vi.waitFor(() => expect(kinds()).toContain("sitemap_warm"), { timeout: 10_000 });
  });
});

describe("the shared builder holds the body the warm-up built", () => {
  it("a file built at boot is answered from the held body when its list cannot be read", async () => {
    let up = true;
    const fetchImpl = (): Promise<Response> => (up ? Promise.resolve(Response.json({ data: [{ road: "A1" }, { road: "A7" }], meta: {} })) : Promise.reject(new Error("down")));
    const realFetch = globalThis.fetch;
    globalThis.fetch = fetchImpl as typeof fetch;
    try {
      const built = await sitemapFile("motorways", "de", "http://127.0.0.1:1");
      expect(built.status).toBe(200);
      expect(heldSitemaps().lists).toBe(1);
      expect(sitemapFileKey("motorways", "de")).toBe("sitemap-motorways-de");
      up = false;
      clearSitemapApiCache();
      clearSiteApiCache();
      const later = await sitemapFile("motorways", "de", "http://127.0.0.1:1");
      expect(later.status).toBe(200);
      expect(later.headers.get("x-vf-degraded")).toBe("1");
      expect(await later.text()).toBe(await built.clone().text());
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

describe("a verified crawler's read of a background list is its page's own (storedLane)", () => {
  it("chooses the lane by the read and the request's class", () => {
    expect(storedLane(true, false, true, "search")).toBe("first");
    expect(storedLane(false, true, false, null)).toBe("first");
    expect(storedLane(false, false, true, "search")).toBe("first");
    expect(storedLane(false, false, true, null)).toBe("background");
    expect(storedLane(false, false, true, "crawler")).toBe("background");
    expect(storedLane(false, false, true, "seo")).toBe("background");
    expect(storedLane(false, false, false, "search")).toBe("card");
    expect(storedLane(false, false, false, null)).toBe("card");
  });

  it("reads the request's class when none is given", () => {
    expect(withAgentClass("search", () => storedLane(false, false, true))).toBe("first");
    expect(withAgentClass(null, () => storedLane(false, false, true))).toBe("background");
  });

  it("behind a queue of card reads, the crawler's list starts first and a person's waits behind the cards", async () => {
    const limiter = createApiLimiter(1);
    const order: string[] = [];
    const hold = await limiter.acquire("card", 1000);
    expect(hold).not.toBeNull();
    const queued = (name: string, lane: ReturnType<typeof storedLane>): Promise<void> =>
      limiter.acquire(lane, 1000).then((release) => {
        order.push(name);
        release?.();
      });
    const all = [queued("card", "card"), queued("person-sitemap", storedLane(false, false, true, null)), queued("crawler-sitemap", storedLane(false, false, true, "search"))];
    hold?.();
    await Promise.all(all);
    expect(order).toEqual(["crawler-sitemap", "card", "person-sitemap"]);
  });
});

describe("the shared builder never answers an empty or missing list with a urlset", () => {
  /** Every API read answered with `reply` (the catalogue's empty page, or a failure). */
  async function withApi<T>(reply: (url: URL) => Promise<Response>, fn: () => Promise<T>): Promise<T> {
    const realFetch = globalThis.fetch;
    globalThis.fetch = ((input: string | URL | Request) => reply(new URL(input instanceof Request ? input.url : String(input)))) as typeof fetch;
    try {
      return await fn();
    } finally {
      globalThis.fetch = realFetch;
    }
  }
  const emptyPage = (url: URL): Promise<Response> => {
    const kind = url.pathname.split("/").at(-1) ?? "";
    if (url.pathname.endsWith("/motorways")) return Promise.resolve(Response.json({ data: [], meta: {} }));
    return Promise.resolve(Response.json({ data: { kind, total: 0, items: [] }, meta: { page: { hasMore: false, nextCursor: null } } }));
  };

  it.each(SITEMAP_FILE_KINDS.filter((k) => k !== "exits"))("an empty %s list is the 503, never an empty urlset", async (kind) => {
    const r = await withApi(emptyPage, () => sitemapFile(kind, "en", "http://127.0.0.1:2"));
    expect(r.status).toBe(503);
  });

  it("a list the API gives is the file, built and held for its address", async () => {
    const rows: Readonly<Record<string, readonly { slug: string; lastModified: string | null; readonly permanent?: true }[]>> = {
      places: [{ slug: "berlin", lastModified: null }],
      roads: [{ slug: "b51", lastModified: "2026-11-01T08:00:00.000Z", permanent: true }],
      states: STATES.map((st) => ({ slug: st.slug, lastModified: null })),
    };
    const page = (url: URL): Promise<Response> => {
      const kind = url.pathname.split("/").at(-1) ?? "";
      const items = rows[kind] ?? [];
      return Promise.resolve(Response.json({ data: { kind, total: items.length, items }, meta: { page: { hasMore: false, nextCursor: null } } }));
    };
    for (const kind of ["places", "roads", "states"] as const) {
      const r = await withApi(page, () => sitemapFile(kind, "de", "http://127.0.0.1:4"));
      expect(r.status, kind).toBe(200);
      expect(r.headers.get("content-type"), kind).toMatch(/^application\/xml/u);
      // one <loc> per listed record, as the other sitemap tests read a file
      const locs = [...(await r.text()).matchAll(/<loc>([^<]+)<\/loc>/gu)].map((m) => m[1] ?? "");
      expect(locs.length, kind).toBe(rows[kind]?.length);
    }
    expect(heldSitemaps().lists).toBe(3);
  });

  it.each([...SITEMAP_FILE_KINDS])("a %s list the API does not give, with nothing held, is the 503", async (kind) => {
    const r = await withApi(() => Promise.reject(new Error("down")), () => sitemapFile(kind, "de", "http://127.0.0.1:3"));
    expect(r.status).toBe(503);
    expect(r.headers.get("retry-after")).toBe(kind === "exits" ? "180" : "300");
  });

  it.each([
    ["places", placesRoute],
    ["motorways", motorwaysRoute],
    ["exits", exitsRoute],
    ["stations", stationsRoute],
    ["roads", roadsRoute],
    ["states", statesRoute],
  ] as const)("the %s route has no file for a language that is no sitemap language", async (_kind, route) => {
    for (const lang of ["fr", "xx", undefined]) {
      const r = await Promise.resolve(route({ params: { lang } } as unknown as APIContext));
      expect(r.status).toBe(404);
    }
    // a sitemap language reads its list through the shared builder: none given and none held, the 503
    const de = await withApi(() => Promise.reject(new Error("down")), () => Promise.resolve(route({ params: { lang: "de" } } as unknown as APIContext)));
    expect(de.status).toBe(503);
  });
});

describe("the page modules' preload (the first render after a roll)", () => {
  it("loads every page module before the sitemaps are built, and the process is not ready until it ended", async () => {
    const order: string[] = [];
    let release: () => void = () => undefined;
    const preload = (): Promise<PreloadResult> =>
      new Promise((r) => {
        order.push("preload");
        release = () => r({ loaded: 3, failed: 0, failures: [] });
      });
    const build = (kind: string, lang: string): Promise<Response> => (order.push(`${kind}-${lang}`), Promise.resolve(new Response("", { status: 200 })));
    warmSitemaps(API, { preload, build, buildParted: NO_PARTED, now: () => 0 });
    await new Promise((r) => setTimeout(r, 0));
    expect(order).toEqual(["preload"]);
    expect(warmReady()).toBe(false);
    release();
    await vi.waitFor(() => expect(warmReady()).toBe(true));
    expect(order[0]).toBe("preload");
    expect(order.length).toBeGreaterThan(1);
    const line = lines.map((l) => JSON.parse(l) as { kind: string; level: number; count?: number }).find((l) => l.kind === "page_preload");
    expect([line?.level, line?.count]).toEqual([30, 3]);
  });

  it("preloadPages names each failed module; the warm-up writes one level-50 page_preload_failed line per failure with its path and message, and the summary at warn", async () => {
    let calls = 0;
    const ok = (): Promise<unknown> => (calls++, Promise.resolve({}));
    const result = await preloadPages({
      "../pages/index.astro": ok,
      "../pages/[lang]/index.astro": ok,
      "../pages/[lang]/place/[slug].astro": () => Promise.reject(new Error("Cannot find module card-more")),
      "../pages/healthz.ts": () => Promise.reject(new Error("boom")),
    });
    expect(calls).toBe(2);
    expect([result.loaded, result.failed, result.failures.map((f) => f.key)]).toEqual([2, 2, ["pages/<lang>/place/<slug>.astro", "pages/healthz.ts"]]);
    warmSitemaps(API, { preload: () => Promise.resolve(result), buildParted: NO_PARTED, build: () => Promise.resolve(new Response("", { status: 200 })) });
    await vi.waitFor(() => expect(warmReady()).toBe(true));
    const parsed = lines.map((l) => JSON.parse(l) as { kind: string; level: number; key?: string; msg: string });
    expect(parsed.filter((l) => l.kind === "page_preload_failed").map((l) => [l.level, l.key, l.msg])).toEqual([
      [50, "pages/<lang>/place/<slug>.astro", "Cannot find module card-more"],
      [50, "pages/healthz.ts", "boom"],
    ]);
    expect(parsed.find((l) => l.kind === "page_preload")?.level).toBe(40);
  });

  it("a reason that is no Error is still one line, with a fixed message", async () => {
    warmSitemaps(API, { preload: () => Promise.resolve({ loaded: 0, failed: 1, failures: [{ key: "pages/x.astro", reason: "not an Error" }] }), buildParted: NO_PARTED, build: () => Promise.resolve(new Response("", { status: 200 })) });
    await vi.waitFor(() => expect(warmReady()).toBe(true));
    const parsed = lines.map((l) => JSON.parse(l) as { kind: string; level: number; key?: string; msg: string });
    expect(parsed.filter((l) => l.kind === "page_preload_failed").map((l) => [l.level, l.key, l.msg])).toEqual([[50, "pages/x.astro", "a page module failed to load at boot"]]);
  });

  it("a page module's path is a stored key: a route parameter's brackets become the key shape's angle brackets", () => {
    expect(pageKey("../pages/[lang]/autobahn/[road]/[exit].astro")).toBe("pages/<lang>/autobahn/<road>/<exit>.astro");
    expect(pageKey("../pages/sitemap-places-[lang].xml.ts")).toBe("pages/sitemap-places-<lang>.xml.ts");
    expect(boundKey(pageKey("../pages/[lang]/place/[slug].astro"))).toBe("pages/<lang>/place/<slug>.astro");
  });

  it("the preload's loaders are the pages' own modules (Vite's lazy imports of src/pages)", () => {
    const src = readFileSync(new URL("../src/lib/page-preload.ts", import.meta.url), "utf8");
    expect(src).toContain('import.meta.glob(["../pages/**/*.astro", "../pages/**/*.ts"])');
  });
});
