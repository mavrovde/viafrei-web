/**
 * The stop page is indexable (owner 2026-12-22: every stop page that answers 200 is listed in the stop sitemaps), shown
 * on the RENDERED page in the sitemap languages, through Astro's container over the API mock (`api-mock-server.ts`:
 * loopback, no database, no network): a stop of Köln Hbf's walk renders with its head and carries no robots meta, so
 * nothing tells a crawler not to index it, and its canonical is its own address.
 */
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type ViteDevServer } from "vite";
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { startApiMockServer } from "./api-mock-server.js";
import { SITE_ORIGIN } from "../src/site/endpoints.js";
import { DEFAULT_LANG, LIVE_LANGS } from "../src/site/pages.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const STOP_FILE = "/src/pages/[lang]/station/[slug]/stop/[stop].astro";

let api: Awaited<ReturnType<typeof startApiMockServer>> | undefined;
let vite: ViteDevServer | undefined;
let container: AstroContainer;
const saved = process.env["VIAFREI_API_URL"];

beforeAll(async () => {
  api = await startApiMockServer();
  process.env["VIAFREI_API_URL"] = api.url;
  const config = await (getViteConfig({}, { root: ROOT, logLevel: "error" }) as (e: { mode: string; command: "serve" | "build" }) => Promise<Record<string, unknown>>)({ mode: "test", command: "serve" });
  vite = await createServer({ ...config, configFile: false, root: ROOT, logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom" });
  container = await AstroContainer.create();
  await vite.ssrLoadModule(STOP_FILE);
}, 30_000);

afterAll(async () => {
  await vite?.close();
  await api?.close();
  if (saved === undefined) delete process.env["VIAFREI_API_URL"];
  else process.env["VIAFREI_API_URL"] = saved;
});

const render = async (lang: string, slug: string, stop: string): Promise<string> => {
  const mod = (await vite!.ssrLoadModule(STOP_FILE)) as { default: Parameters<AstroContainer["renderToString"]>[0] };
  return container.renderToString(mod.default, {
    params: { lang, slug, stop },
    request: new Request(`${SITE_ORIGIN}/${lang}/station/${slug}/stop/${stop}`, { headers: { "accept-language": lang, "user-agent": "Mozilla/5.0" } }),
    locals: { nonce: "n", googleTag: undefined, clarityId: undefined, mapPlatform: "other" },
  });
};

const canonical = (html: string): string | undefined => /<link rel="canonical" href="([^"]*)"/u.exec(html)?.[1];

describe("a stop address that moved", () => {
  it("is a 301 a browser forgets after a day, so a direction that changes back never holds it in a circle", async () => {
    const mod = (await vite!.ssrLoadModule(STOP_FILE)) as { default: Parameters<AstroContainer["renderToResponse"]>[0] };
    const r = await container.renderToResponse(mod.default, { params: { lang: "de", slug: "KOELN-HBF", stop: "de-05315-11212" }, request: new Request(`${SITE_ORIGIN}/de/station/KOELN-HBF/stop/de-05315-11212`), locals: { nonce: "n", mapPlatform: "other" } as never });
    expect([r.status, r.headers.get("location"), r.headers.get("cache-control")]).toEqual([301, "/de/station/koeln-hbf/stop/de-05315-11212", "public, max-age=86400"]);
  });
});

describe("the stop page is indexable (owner 2026-12-22)", () => {
  // every language the page exists in, not the sitemap languages alone: the head is right wherever a crawler arrives
  for (const lang of LIVE_LANGS) {
    it(`${lang}: rendered with its head, no robots meta, its own canonical, every language's alternate and x-default`, async () => {
      const html = await render(lang, "koeln-hbf", "de-05315-11212");
      expect(html, "rendered").toMatch(/class="stpage__lead"/u);
      expect(html).not.toMatch(/<meta name="robots"/u);
      expect(html).not.toMatch(/noindex/u);
      expect(canonical(html)).toBe(`${SITE_ORIGIN}/${lang}/station/koeln-hbf/stop/de-05315-11212`);
      expect(html.match(/<link rel="canonical"/gu)).toHaveLength(1);
      const alternates = new Map([...html.matchAll(/<link rel="alternate" hreflang="([^"]*)" href="([^"]*)"/gu)].map((m) => [m[1], m[2]]));
      expect([...alternates.keys()].sort()).toEqual([...LIVE_LANGS, "x-default"].sort());
      for (const l of LIVE_LANGS) expect(alternates.get(l), l).toBe(`${SITE_ORIGIN}/${l}/station/koeln-hbf/stop/de-05315-11212`);
      expect(alternates.get("x-default")).toBe(`${SITE_ORIGIN}/${DEFAULT_LANG}/station/koeln-hbf/stop/de-05315-11212`);
    });
  }
});
