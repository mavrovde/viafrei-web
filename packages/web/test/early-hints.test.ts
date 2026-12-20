/**
 * The page's `Link` header for Cloudflare Early Hints (owner 2026-12-20, `lib/early-hints.ts`): a page `Base.astro`
 * rendered names the stylesheet its head preloads, once, as `rel=preload; as=style`; a lab page type (its sheet after
 * the first paint), a fragment, the manifest and a JSON answer name nothing. The real `onRequest` around planted
 * renders; the API is a stub (`fetch`), so nothing leaves the test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { preloadLink } from "../src/lib/early-hints.js";
import { clearHeldPages } from "../src/lib/page-held.js";
import { setLogSink } from "../src/lib/log.js";
import { VERIFIED_BOT_HEADER } from "../src/overload/verified-class.js";
import { DEGRADED_HEADER } from "../src/lib/degraded.js";

vi.mock("astro:middleware", () => ({ defineMiddleware: <T>(f: T): T => f }));

type Locals = Record<string, unknown>;
type Mw = (context: unknown, next: () => Promise<Response>) => Promise<Response>;
const GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const SHEET = "/_astro/sheet.DxQ3n7aB.css";
const PAGE = `<!doctype html><html><head><link rel="preload" href="${SHEET}" as="style"></head><body><h1>Neuigkeiten</h1></body></html>`;

beforeEach(() => {
  clearHeldPages();
  vi.stubGlobal("fetch", (url: string) => Promise.resolve(url.endsWith("/v1/pressure") ? new Response(JSON.stringify({ data: { state: "ok" } }), { status: 200, headers: { "content-type": "application/json" } }) : new Response("[]", { status: 200, headers: { "content-type": "application/json" } })));
});
afterEach(() => {
  vi.unstubAllGlobals();
  clearHeldPages();
});

/** A render answering `body` as `type`; `sheet` is what `Base.astro` leaves in `locals.preloadSheet` (undefined: no Base). */
const render = (body: string, type: string, sheet?: string | null) => (locals: Locals) => (): Promise<Response> => {
  if (sheet !== undefined) locals["preloadSheet"] = sheet;
  return Promise.resolve(new Response(body, { status: 200, headers: { "content-type": type, "cache-control": "no-store" } }));
};

async function run(path: string, routePattern: string, next: (l: Locals) => () => Promise<Response>, crawler = false): Promise<Response> {
  const { onRequest } = (await import("../src/middleware.js")) as unknown as { onRequest: Mw };
  const url = new URL(`http://127.0.0.1${path}`);
  const locals: Locals = {};
  const headers: Record<string, string> = crawler ? { "user-agent": GOOGLEBOT, [VERIFIED_BOT_HEADER]: "1" } : { "user-agent": BROWSER };
  return onRequest({ request: new Request(url, { headers }), url, locals, routePattern }, next(locals));
}

/** A verified crawler's miss: the 503 a held copy is replayed over (`lib/page-held.ts`). */
const unavailable = () => (): Promise<Response> => Promise.resolve(new Response(null, { status: 503, headers: { "retry-after": "60", "cache-control": "no-store", [DEGRADED_HEADER]: "1" } }));

/** A render whose shell leaves first and that names its sheet only in the piece after it. */
const lateSheet = (locals: Locals) => (): Promise<Response> => {
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(c) {
      c.enqueue(enc.encode("<!doctype html><html><head></head><body><h1>Spät</h1>"));
      await new Promise((r) => setTimeout(r, 5));
      locals["preloadSheet"] = SHEET;
      c.enqueue(enc.encode("</body></html>"));
      c.close();
    },
  });
  return Promise.resolve(new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } }));
};

describe("preloadLink: the Link value of the page's preloaded stylesheet", () => {
  it("a bundled sheet path is a style preload", () => {
    expect(preloadLink(SHEET)).toBe(`<${SHEET}>; rel=preload; as=style`);
  });
  it.each([
    ["no sheet", null],
    ["no Base render", undefined],
    ["another origin", "https://cdn.example/sheet.css"],
    ["protocol-relative", "//cdn.example/sheet.css"],
    ["not a stylesheet", "/_astro/font.woff2"],
    ["a query", "/_astro/sheet.css?v=1"],
    ["a header break", "/_astro/a.css>, </x.css"],
    ["a parent step", "/_astro/../x.css"],
  ])("%s is no preload", (_, href) => {
    expect(preloadLink(href)).toBeNull();
  });
});

describe("the middleware's Link header (Cloudflare Early Hints)", () => {
  it("a page Base rendered names its preloaded sheet, once, beside its CSP with a nonce", async () => {
    const res = await run("/de/news", "/[lang]/news", render(PAGE, "text/html; charset=utf-8", SHEET));
    expect(res.status).toBe(200);
    expect(res.headers.get("link")).toBe(`<${SHEET}>; rel=preload; as=style`);
    expect(res.headers.get("content-security-policy")).toMatch(/style-src [^;]*'nonce-/);
    await res.text();
  });
  it("a lab page type, its sheet fetched after the first paint, names nothing", async () => {
    const res = await run("/de", "/[lang]", render(PAGE, "text/html; charset=utf-8", null));
    expect(res.status).toBe(200);
    expect(res.headers.get("link")).toBeNull();
    await res.text();
  });
  it("a fragment (HTML no Base rendered) names nothing", async () => {
    const res = await run("/fragment/live-map", "/fragment/live-map", render(`<section><p>Karte</p></section>`, "text/html; charset=utf-8"));
    expect(res.headers.get("link")).toBeNull();
    await res.text();
  });
  it.each([
    ["the manifest", "/manifest.webmanifest", "application/manifest+json"],
    ["a JSON answer", "/api/suggest", "application/json"],
  ])("%s names nothing", async (_, path, type) => {
    const res = await run(path, path, render("{}", type));
    expect(res.headers.get("link")).toBeNull();
    await res.text();
  });

  it("a page that names its sheet after its first piece left logs the late declaration: its headers had no Link", async () => {
    const lines: string[] = [];
    const restore = setLogSink((l) => lines.push(l));
    try {
      const res = await run("/de/news", "/[lang]/news", lateSheet);
      expect(res.headers.get("link")).toBeNull();
      await res.text();
    } finally {
      restore();
    }
    const late = lines.filter((l) => l.includes("csp_late_declaration"));
    expect(late).toHaveLength(1);
    expect(late[0]).toContain("preloadSheet");
  });
});

describe("a held page replayed to a verified crawler keeps the Link header the render had", () => {
  const PLACE = "/de/place/koeln";
  const PATTERN = "/[lang]/place/[slug]";
  it.each([
    ["a page that preloaded its sheet names it", SHEET, `<${SHEET}>; rel=preload; as=style`],
    ["a page with no preloaded sheet names nothing", null, null],
  ])("%s", async (_, sheet, want) => {
    const first = await run(PLACE, PATTERN, render(PAGE, "text/html; charset=utf-8", sheet), true);
    await first.text();
    const miss = await run(PLACE, PATTERN, unavailable, true);
    expect(miss.status).toBe(200);
    expect(miss.headers.get(DEGRADED_HEADER)).toBe("1");
    expect(miss.headers.get("link")).toBe(want);
    await miss.text();
  });
});
