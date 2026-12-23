/**
 * A page's time split (`page_timing`): the wall time any API read of the request was pending, and the rest. The final
 * round of 2026-12-16 could not tell a page's render from its reads; this line does, behind WEB_PAGE_TIMING_LINE.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { inApiProblems, newApiProblems } from "../src/lib/api-problems.js";
import { pageTimingOf, readBegins } from "../src/lib/page-timing.js";
import { SETTING_SPECS } from "../src/lib/settings.js";

vi.mock("astro:middleware", () => ({ defineMiddleware: <T>(f: T): T => f }));

const clockAt = (): { now: () => number; set: (t: number) => void } => {
  let t = 0;
  return { now: () => t, set: (v) => { t = v; } };
};

describe("the read wait of one request", () => {
  it("is the union of its reads' open times, never their sum", () => {
    const c = clockAt();
    const req = newApiProblems();
    inApiProblems(req, () => {
      const a = readBegins(c.now); // 0..100
      c.set(40);
      const b = readBegins(c.now); // 40..150
      c.set(100);
      a();
      c.set(150);
      b();
      c.set(300);
      const d = readBegins(c.now); // 300..320
      c.set(320);
      d();
    });
    expect(pageTimingOf(req, c.now)).toMatchObject({ readWaitMs: 170, reads: 3 });
  });

  it("counts a read still open up to now, and an end called twice once", () => {
    const c = clockAt();
    const req = newApiProblems();
    let end: () => void = () => undefined;
    inApiProblems(req, () => {
      end = readBegins(c.now);
    });
    c.set(50);
    expect(pageTimingOf(req, c.now)).toMatchObject({ readWaitMs: 50, reads: 1 });
    end();
    end();
    c.set(90);
    expect(pageTimingOf(req, c.now)).toMatchObject({ readWaitMs: 50, reads: 1 });
  });

  it("counts a call without an answer: still open, up to now; ended without one, its whole time, once", () => {
    const c = clockAt();
    const req = newApiProblems();
    inApiProblems(req, () => {
      const read = readBegins(c.now);
      read.calling();
      c.set(500);
      expect(pageTimingOf(req, c.now)).toMatchObject({ calls: 1, callMs: 500, callMaxMs: 500 });
      expect(pageTimingOf(req, c.now)).toMatchObject({ calls: 1, callMs: 500, callMaxMs: 500 });
      read.called(1500);
      c.set(1600);
      expect(pageTimingOf(req, c.now)).toMatchObject({ calls: 1, callMs: 1500, callMaxMs: 1500 });
    });
  });

  it("a read outside any request counts for no page; a request with no read waited 0", () => {
    const c = clockAt();
    readBegins(c.now)();
    const req = newApiProblems();
    expect(pageTimingOf(req, c.now)).toEqual({ readWaitMs: 0, reads: 0, calls: 0, joined: 0, stages: 0, queueMs: 0, queueMaxMs: 0, callMs: 0, callMaxMs: 0, bodyMs: 0, bodyMaxMs: 0, heldOverMs: 0, heldOverMaxMs: 0, locationAsks: 0 });
  });

  it("is off by default and its minimum is 0: today no line is written", () => {
    expect(SETTING_SPECS.pageTimingLine.def).toBe(0);
    expect(SETTING_SPECS.pageTimingMinMs.def).toBe(0);
  });
});

type Mw = (context: unknown, next: () => Promise<Response>) => Promise<Response>;
const BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

describe("the middleware's page_timing line", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  async function page(env: Readonly<Record<string, string>>, readMs: number, o: { readonly late?: "late" | "refused" | "failed"; readonly cacheControl?: string } = {}): Promise<Record<string, unknown>[]> {
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    vi.resetModules();
    vi.stubGlobal("fetch", (url: string) => Promise.resolve(new Response(JSON.stringify(url.endsWith("/v1/pressure") ? { data: { state: "ok" } } : { data: [] }), { status: 200, headers: { "content-type": "application/json" } })));
    const { onRequest } = (await import("../src/middleware.js")) as unknown as { onRequest: Mw };
    const timing = await import("../src/lib/page-timing.js");
    const { setLogSink } = await import("../src/lib/log.js");
    const lines: string[] = [];
    const restore = setLogSink((l) => lines.push(l));
    try {
      const url = new URL("http://127.0.0.1/de/autobahn/a3");
      // the render waits on one read of `readMs` (7 ms of it for its permit, 2 ms for its body), then writes the page
      const next = async (): Promise<Response> => {
        const end = timing.readBegins();
        end.waits();
        end.queued(7);
        end.calling();
        await new Promise((r) => setTimeout(r, readMs));
        end.called(readMs);
        end.bodyRead(2);
        end.heldOver(0);
        timing.noteLocationAsked();
        end();
        if (o.late !== undefined) timing.notePageLate(o.late);
        return new Response("<!doctype html><html><head></head><body><h1>A3</h1></body></html>", { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
      };
      const r = await onRequest({ request: new Request(url, { headers: { "user-agent": BROWSER, ...(o.cacheControl === undefined ? {} : { "cache-control": o.cacheControl }) } }), url, locals: {}, routePattern: "/[lang]/autobahn/[road]/[...rest]" }, next);
      await r.text();
    } finally {
      restore();
    }
    return lines.map((l) => JSON.parse(l) as Record<string, unknown>).filter((l) => l["kind"] === "page_timing");
  }

  it("switched on, a page writes one line: total, read wait and the rest, by its route template", async () => {
    const got = await page({ WEB_PAGE_TIMING_LINE: "1" }, 40);
    expect(got).toHaveLength(1);
    const l = got[0]!;
    expect(String(l["key"])).toMatch(/^\/:?\w*lang\w*\/autobahn\//u);
    expect(l["status"]).toBe(200);
    expect(l["reads"]).toBe(1);
    expect(Number(l["readWaitMs"])).toBeGreaterThanOrEqual(35);
    expect(Number(l["renderMs"])).toBe(Number(l["ms"]) - Number(l["readWaitMs"]));
    // where the wait went (2026-12-22), as aggregates on the page's one line: never a line per read
    expect(l).toMatchObject({ stages: 1, calls: 1, joined: 0, queueMs: 7, queueMaxMs: 7, callMs: 40, callMaxMs: 40, bodyMs: 2, bodyMaxMs: 2, heldOverMs: 0, heldOverMaxMs: 0, locationAsks: 1 });
  });

  it("a complete page that was no reload carries neither mark", async () => {
    const [l] = await page({ WEB_PAGE_TIMING_LINE: "1" }, 1);
    expect(l).not.toHaveProperty("late");
    expect(l).not.toHaveProperty("reload");
  });

  it.each(["late", "refused", "failed"] as const)("a page that ended with the late block says why (%s): the share of complete pages can be counted", async (late) => {
    const [l] = await page({ WEB_PAGE_TIMING_LINE: "1" }, 1, { late });
    expect(l).toMatchObject({ late });
    expect(l).not.toHaveProperty("reload");
  });

  it.each(["max-age=0", "no-cache", "no-store, max-age=0"])("a browser's reload (Cache-Control: %s) is marked, the late block's one reload among them", async (cacheControl) => {
    const [l] = await page({ WEB_PAGE_TIMING_LINE: "1" }, 1, { cacheControl });
    expect(l).toMatchObject({ reload: 1 });
    expect(l).not.toHaveProperty("late");
  });

  it("a navigation's request (no Cache-Control, or another) is no reload", async () => {
    const { isBrowserReload } = await import("../src/lib/page-timing.js");
    expect([null, "", "max-age=60", "max-age=00", "only-if-cached"].map(isBrowserReload)).toEqual([false, false, false, false, false]);
    expect(["max-age=0", "MAX-AGE=0", "no-cache", "max-age=0, no-transform"].map(isBrowserReload)).toEqual([true, true, true, true]);
  });

  it("off (the default), no line", async () => {
    expect(await page({}, 1)).toHaveLength(0);
  });

  it("a page under the minimum writes none", async () => {
    expect(await page({ WEB_PAGE_TIMING_LINE: "1", WEB_PAGE_TIMING_MIN_MS: "60000" }, 1)).toHaveLength(0);
  });
});
