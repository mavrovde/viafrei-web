/**
 * #1205 review N7, behavioural: the real `onRequest` around a planted page. A verified crawler's 503 is replayed from
 * the render a verified crawler was served; a person's render — with or without a cookie — is never held, and neither
 * is a crawler's render that declared it read the visitor. The digest is a stub (`fetch`), so nothing leaves the test.
 */
import { all, text as textOf } from "@viafrei/design/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEGRADED_HEADER } from "../src/lib/degraded.js";
import { clearHeldPages, heldPages } from "../src/lib/page-held.js";
import { VERIFIED_BOT_HEADER } from "../src/overload/verified-class.js";

vi.mock("astro:middleware", () => ({ defineMiddleware: <T>(f: T): T => f }));

type Locals = Record<string, unknown>;
type Mw = (context: unknown, next: () => Promise<Response>) => Promise<Response>;
const GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const PATH = "/de/place/koeln";

beforeEach(() => {
  clearHeldPages();
  // the pressure probe answers "not saturated"; every other digest read is a small fragment
  vi.stubGlobal("fetch", (url: string) => Promise.resolve(url.endsWith("/v1/pressure") ? new Response(JSON.stringify({ data: { state: "ok" } }), { status: 200, headers: { "content-type": "application/json" } }) : new Response("[]", { status: 200, headers: { "content-type": "application/json" } })));
});
afterEach(() => {
  vi.unstubAllGlobals();
  clearHeldPages();
});

const page = (marker: string, onLocals?: (l: Locals) => void) => (locals: Locals) => (): Promise<Response> => {
  onLocals?.(locals);
  return Promise.resolve(new Response(`<!doctype html><html><head><script nonce="x">1</script></head><body><h1>${marker}</h1></body></html>`, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } }));
};
const unavailable = () => (): Promise<Response> => Promise.resolve(new Response(null, { status: 503, headers: { "retry-after": "60", "cache-control": "no-store", [DEGRADED_HEADER]: "1" } }));

async function run(who: "crawler" | "person", next: (l: Locals) => () => Promise<Response>, o: { cookie?: boolean } = {}): Promise<Response> {
  const { onRequest } = (await import("../src/middleware.js")) as unknown as { onRequest: Mw };
  const url = new URL(`http://127.0.0.1${PATH}`);
  const headers: Record<string, string> = who === "crawler" ? { "user-agent": GOOGLEBOT, [VERIFIED_BOT_HEADER]: "1" } : { "user-agent": BROWSER };
  if (o.cookie === true) headers["cookie"] = "vf_place=koeln";
  const locals: Locals = {};
  const r = await onRequest({ request: new Request(url, { headers }), url, locals, routePattern: "/[lang]/place/[slug]" }, next(locals));
  // the page leaves as it renders, and a render is held once it has ended: read to its end, as the server does
  await r.clone().text();
  return r;
}

describe("#1205 review N7: the middleware holds only a verified crawler's own render, and replays it to a verified crawler", () => {
  it("a verified crawler's 503 is answered with the render a verified crawler was served before", async () => {
    expect((await run("crawler", page("crawler-render"))).status).toBe(200);
    expect(heldPages().pages).toBe(1);
    const miss = await run("crawler", unavailable);
    expect(miss.status).toBe(200);
    expect(miss.headers.get(DEGRADED_HEADER)).toBe("1");
    expect(all(await miss.text(), "h1").map(textOf)).toEqual(["crawler-render"]);
  });

  it("a page that says how long its copy may be shown (locals.copyMaxAgeMs) is not replayed past it", async () => {
    const real = Date.now;
    await run("crawler", page("for-a-day", (l) => (l["copyMaxAgeMs"] = 60_000)));
    expect((await run("crawler", unavailable)).status).toBe(200);
    try {
      Date.now = () => real() + 61_000;
      expect((await run("crawler", unavailable)).status).toBe(503);
    } finally {
      Date.now = real;
    }
  });

  it("a person's render is never held, without and with a cookie: the crawler's later miss stays the 503", async () => {
    expect((await run("person", page("person-render"))).status).toBe(200);
    expect((await run("person", page("person-render-cookie"), { cookie: true })).status).toBe(200);
    expect(heldPages().pages).toBe(0);
    expect((await run("crawler", unavailable)).status).toBe(503);
  });

  it("a verified crawler's render that read the visitor (locals.perVisitor) is not held", async () => {
    await run("crawler", page("near-ip", (l) => (l["perVisitor"] = true)));
    expect(heldPages().pages).toBe(0);
    expect((await run("crawler", unavailable)).status).toBe(503);
  });

  it("a person's 503 is never answered from a crawler's copy", async () => {
    await run("crawler", page("crawler-render"));
    const r = await run("person", unavailable);
    expect(r.status).toBe(503);
  });
});

describe("a page with a part that could not be read", () => {
  const partly = (marker: string) => (locals: Locals) => async (): Promise<Response> => {
    const { createApiCache } = await import("../src/api/cache.js");
    const cache = createApiCache({ baseUrl: "http://api.test", env: {}, fetchImpl: () => Promise.reject(new TypeError("fetch failed")) });
    // twice at once: the second joins the first's call, and its part is missing all the same
    await Promise.all([cache.get("/v1/nearby", { at: "1,1" }, {}), cache.get("/v1/nearby", { at: "1,1" }, {})]);
    return page(marker)(locals)();
  };

  it("is answered, and is one line with the operation and the reason", async () => {
    const { setLogSink } = await import("../src/lib/log.js");
    const lines: string[] = [];
    const restore = setLogSink((l) => lines.push(l));
    try {
      expect((await run("crawler", partly("one-part-missing"))).status).toBe(200);
    } finally {
      restore();
    }
    const said = lines.map((l) => JSON.parse(l) as Record<string, unknown>).filter((l) => "failed" in l);
    expect(said).toHaveLength(1);
    expect(said[0]).toMatchObject({ level: 40, kind: "page_degraded", key: "/:lang/place/:slug", status: 200, failed: { "/v1/nearby": { unreachable: 2 } } });
    expect(JSON.stringify(said)).not.toContain("1,1");
  });

  /** What a verified crawler's 503 is answered with after these renders. */
  const replayedAfter = async (...renders: readonly ((l: Locals) => () => Promise<Response>)[]): Promise<readonly string[]> => {
    for (const r of renders) await run("crawler", r);
    const miss = await run("crawler", unavailable);
    return miss.status === 200 ? all(await miss.text(), "h1").map(textOf) : [String(miss.status)];
  };
  it("is held where no whole copy is, never in the place of one, and gives way to the next whole one", async () => {
    expect(await replayedAfter(page("whole"), partly("partial"))).toEqual(["whole"]);
    clearHeldPages();
    expect(await replayedAfter(partly("partial"))).toEqual(["partial"]);
    expect(await replayedAfter(partly("later partial"))).toEqual(["later partial"]);
    expect(await replayedAfter(page("whole"))).toEqual(["whole"]);
    expect(await replayedAfter(page("newer whole"))).toEqual(["newer whole"]);
  });
  it("one past its time is no whole copy any more", async () => {
    const real = Date.now;
    await run("crawler", page("for a minute", (l) => (l["copyMaxAgeMs"] = 60_000)));
    try {
      Date.now = () => real() + 61_000;
      expect(await replayedAfter(partly("partial"))).toEqual(["partial"]);
    } finally {
      Date.now = real;
    }
  });
  it("one the API refused a read of is not held, as before", async () => {
    const refused = (locals: Locals) => async (): Promise<Response> => {
      const { createApiCache } = await import("../src/api/cache.js");
      await createApiCache({ baseUrl: "http://api.test", env: {}, fetchImpl: () => Promise.resolve({ status: 503, headers: { get: () => null }, json: () => Promise.resolve({}) }) }).get("/v1/nearby", { at: "1,1" }, {});
      return page("refused")(locals)();
    };
    expect(await replayedAfter(refused)).toEqual(["503"]);
  });
});

describe("a page nobody can tell now", () => {
  it("200, 503, 503: a 503 keeps the copy, both are answered with it", async () => {
    await run("crawler", page("old-page"));
    for (let i = 0; i < 2; i++) {
      const r = await run("crawler", unavailable);
      expect(r.status).toBe(200);
      expect(all(await r.text(), "h1").map(textOf)).toEqual(["old-page"]);
    }
  });
});

describe("the API's refusals a page met: counted through the streamed body, on the page's one line", () => {
  /** A page whose layout reads the API while its body streams (Astro renders a layout as the body is read): the read is refused. */
  const streamed = (code: string) => (): (() => Promise<Response>) => async () => {
    const { createApiCache } = await import("../src/api/cache.js");
    const cache = createApiCache({ baseUrl: "http://api.test", env: {}, fetchImpl: () => Promise.resolve({ status: 429, headers: { get: (n: string) => (n === "content-type" ? "application/problem+json" : null) }, json: () => Promise.resolve({ type: `https://api.viafrei.de/problems/${code}`, code }) }) });
    let sent = false;
    const body = new ReadableStream<Uint8Array>({
      async pull(c) {
        if (sent) return c.close();
        sent = true;
        const a = await cache.get("/v1/weather-risk", { at: "50.9,6.9" }, {});
        c.enqueue(new TextEncoder().encode(`<!doctype html><html><head></head><body><h1>${a.state}</h1></body></html>`));
      },
    });
    return new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  };

  it("a layout's read refused (429) while the body streams: the 200 writes its page_degraded line with the problem type", async () => {
    const { setLogSink } = await import("../src/lib/log.js");
    const lines: string[] = [];
    const restore = setLogSink((l) => lines.push(l));
    try {
      const r = await run("person", streamed("overloaded"));
      expect(r.status).toBe(200);
      expect(all(await r.text(), "h1").map(textOf)).toEqual(["error"]);
      const degraded = lines.map((l) => JSON.parse(l) as Record<string, unknown>).filter((l) => l["kind"] === "page_degraded");
      expect(degraded).toHaveLength(1);
      expect(degraded[0]!["problems"]).toEqual({ "429 overloaded": 1 });
      expect(degraded[0]!["status"]).toBe(200);
    } finally {
      restore();
    }
  });

  it("a page's 503 says where its time went: its one call to the API and how long it took, beside the page's own time; a person's loading page is a figure of its own", async () => {
    const { setLogSink } = await import("../src/lib/log.js");
    const { createApiCache } = await import("../src/api/cache.js");
    const lines: string[] = [];
    const restore = setLogSink((l) => lines.push(l));
    const late = () => async (): Promise<Response> => {
      const cache = createApiCache({ baseUrl: "http://api.test", env: {}, fetchImpl: () => new Promise((done) => setTimeout(() => done(new Response("{}", { status: 503 })), 60)) });
      await cache.get("/v1/weather-risk", { at: "50.9,6.9" }, {});
      return new Response(null, { status: 503 });
    };
    try {
      expect((await run("person", late)).status).toBe(503);
      expect((await run("person", unavailable)).status).toBe(503);
      expect((await run("crawler", unavailable)).status).toBe(503);
      const failed = lines.map((l) => JSON.parse(l) as Record<string, number>).filter((l) => l["status"] === 503 && l["calls"] !== undefined);
      // an error without the mark, the loading page, and the same state as anybody else gets it
      expect(failed.map((l) => [l["kind"], l["level"]])).toEqual([["route_5xx", 50], ["page_loading", 40], ["route_5xx", 50]]);
      expect(failed[0]).toMatchObject({ calls: 1, joined: 0, queueMaxMs: expect.any(Number) as number });
      expect(failed[0]!["callMaxMs"]).toBeGreaterThanOrEqual(50);
      expect(failed[0]!["readWaitMs"]).toBeGreaterThanOrEqual(failed[0]!["callMaxMs"]! - 1);
      // a page that asked nothing says so: its 503 is its own
      expect(failed[1]).toMatchObject({ calls: 0, joined: 0, readWaitMs: 0, queueMaxMs: 0, callMaxMs: 0 });
    } finally {
      restore();
    }
  });

  it("a verified crawler's 200 that met a refusal is not held: the fuller copy held before stays the replay", async () => {
    await run("crawler", page("full-render"));
    expect(heldPages().pages).toBe(1);
    expect((await run("crawler", streamed("rate-limited"))).status).toBe(200);
    const miss = await run("crawler", unavailable);
    expect(all(await miss.text(), "h1").map(textOf)).toEqual(["full-render"]);
  });
});
