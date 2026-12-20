/**
 * The page's `Link` header for Cloudflare Early Hints (owner 2026-12-20, `lib/early-hints.ts`): a page `Base.astro`
 * rendered names the stylesheet its head preloads, once, as `rel=preload; as=style`; a lab page type (its sheet after
 * the first paint), a fragment, the manifest and a JSON answer name nothing. The real `onRequest` around planted
 * renders; the API is a stub (`fetch`), so nothing leaves the test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { preloadLink } from "../src/lib/early-hints.js";
import { clearHeldPages } from "../src/lib/page-held.js";

vi.mock("astro:middleware", () => ({ defineMiddleware: <T>(f: T): T => f }));

type Locals = Record<string, unknown>;
type Mw = (context: unknown, next: () => Promise<Response>) => Promise<Response>;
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

async function run(path: string, routePattern: string, next: (l: Locals) => () => Promise<Response>): Promise<Response> {
  const { onRequest } = (await import("../src/middleware.js")) as unknown as { onRequest: Mw };
  const url = new URL(`http://127.0.0.1${path}`);
  const locals: Locals = {};
  return onRequest({ request: new Request(url, { headers: { "user-agent": BROWSER } }), url, locals, routePattern }, next(locals));
}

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
});
