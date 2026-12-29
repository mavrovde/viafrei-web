/**
 * The real `onRequest` while the site's queue for an API permit is long: a page that reads the database is not started,
 * for a person, a scraper and a crawler alike; a verified crawler gets the copy held for it; everything cheap is served.
 * The API is a stub (`fetch`) and the clock a fake one; nothing leaves the test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { siteApiLimiter } from "../src/api/cache.js";
import { setLogSink } from "../src/lib/log.js";
import { clearHeldPages } from "../src/lib/page-held.js";
import { VERIFIED_BOT_HEADER } from "../src/overload/verified-class.js";

vi.mock("astro:middleware", () => ({ defineMiddleware: <T>(f: T): T => f }));

type Mw = (context: unknown, next: () => Promise<Response>) => Promise<Response>;
const PERSON = { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36", "x-forwarded-for": "198.51.100.23" };
const GOOGLE = { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", [VERIFIED_BOT_HEADER]: "1" };
const CURL = { "user-agent": "curl/8.0" };
const START = Date.parse("2026-12-28T12:00:00Z");

let passedMs = 0;
let lines: Record<string, unknown>[] = [];
let unsink = (): void => undefined;
beforeEach(() => {
  // every case begins long after the one before: the process's one judge has forgotten it
  passedMs += 600_000;
  vi.useFakeTimers({ toFake: ["Date", "performance"], now: START });
  vi.advanceTimersByTime(passedMs);
  lines = [];
  unsink = setLogSink((l) => void lines.push(JSON.parse(l) as Record<string, unknown>));
  clearHeldPages();
  vi.stubGlobal("fetch", () => Promise.resolve(new Response(JSON.stringify({ data: [] }), { status: 200, headers: { "content-type": "application/json" } })));
});
afterEach(() => {
  unsink();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
/** How long a page's own read waits for a permit from now on, a second later. */
const waits = (ms: number): void => {
  vi.spyOn(siteApiLimiter(), "load").mockReturnValue({ ownMs: ms, cardsMs: ms, readMs: 50 });
  vi.advanceTimersByTime(1000);
};

async function ask(headers: Record<string, string>, path = "/de/place/koeln", route = "/[lang]/place/[slug]"): Promise<{ readonly r: Response; readonly rendered: boolean; readonly body: string }> {
  const { onRequest } = (await import("../src/middleware.js")) as unknown as { onRequest: Mw };
  const url = new URL(`http://127.0.0.1${path}`);
  let rendered = false;
  const next = (): Promise<Response> => ((rendered = true), Promise.resolve(new Response("<!doctype html><html><body><h1>Köln</h1></body></html>", { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } })));
  const r = await onRequest({ request: new Request(url, { headers }), url, locals: {}, routePattern: route }, next);
  return { r, rendered, body: await r.text() };
}

/** The wait is too long, and stays so for as long as it takes to be more than a moment's rush: the page asked at its start is made. */
async function busy(): Promise<void> {
  waits(7000);
  expect((await ask(PERSON, "/de/place/berlin")).rendered).toBe(true);
  vi.advanceTimersByTime(500);
}

describe("a busy server", () => {
  it("starts no page that reads the database, whoever asks and however often: 503 with the measured time, never a 429", async () => {
    await busy();
    for (const who of [PERSON, CURL, { "user-agent": "SemrushBot/7" }, GOOGLE, {}]) {
      for (let i = 0; i < 6; i++) {
        const { r, rendered } = await ask(who);
        expect([r.status, r.headers.get("retry-after"), rendered, r.headers.get("set-cookie")], JSON.stringify(who)).toEqual([503, "7", false, null]);
      }
    }
    expect(lines.filter((l) => l["kind"] === "page_busy")).toHaveLength(30);
    expect(lines.find((l) => l["kind"] === "page_busy")).toMatchObject({ level: 40, key: "/:lang/place/:slug", busyBy: "page", expectedWaitMs: 7000, retryAfterS: 7 });
    // no address, no user agent and no slug in what is written
    expect(JSON.stringify(lines)).not.toMatch(/198\.51|curl|Mozilla|koeln/u);
  });

  it("has a page for a person that asks again by itself, and the security headers of every page", async () => {
    await busy();
    const { r, body } = await ask(PERSON);
    expect(body).toContain('http-equiv="refresh" content="7;url=/de/place/koeln?vf_wait=1"');
    expect(r.headers.get("content-security-policy")).not.toBeNull();
  });

  it("hands a verified crawler the copy it was last served; a client that only claims to be one gets none", async () => {
    expect((await ask(GOOGLE)).rendered).toBe(true);
    await busy();
    const { r, rendered, body } = await ask(GOOGLE);
    expect([r.status, rendered]).toEqual([200, false]);
    expect(body).toContain("Köln");
    expect((await ask({ "user-agent": GOOGLE["user-agent"] })).r.status).toBe(503);
  });

  it("serves what is cheap as always, and every page again as soon as the wait is short", async () => {
    await busy();
    expect((await ask(PERSON)).r.status).toBe(503);
    expect((await ask(PERSON, "/de/news", "/[lang]/news")).r.status).toBe(200);
    // twice this wait is half a page's time: a page's own reads come one after the other
    waits(500);
    expect((await ask(PERSON)).r.status).toBe(503);
    waits(499);
    expect((await ask(PERSON)).r.status).toBe(200);
  });

  it("a server that is not busy counts nobody: a hundred pages of one address are a hundred pages", async () => {
    for (let i = 0; i < 100; i++) expect((await ask(PERSON)).r.status).toBe(200);
    expect(lines.filter((l) => l["kind"] === "page_busy")).toEqual([]);
  });
});
