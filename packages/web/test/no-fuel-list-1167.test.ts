/**
 * One list names the fuel stations' pages, their sitemap file in each language (data steward, 2026-12-29), and by address
 * and day alone: neither it nor another carries a price or other station data the catalogue might hold (`site/sitemaps.ts`).
 * `llms*.txt` names none, and the corpus crawlers stay off `/<lang>/fuel` in robots.txt (#1167).
 *
 * Every sitemap route FILE under `src/pages` is driven here in every live language against a loopback API whose every
 * catalogue carries planted price and station fields beside its slugs, so a route that printed more than a page's
 * address goes red. No network beyond loopback, no provider.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { APIContext } from "astro";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LIVE_LANGS } from "../src/site/pages.js";
import { ALL_SITEMAPS } from "../src/site/sitemaps.js";
import { CORPUS_DISALLOW, llmsFullTxt, llmsTxt, robotsTxt } from "../src/site/discovery.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "pages");
const PLANTED = ["aral-koeln-deutz", "shell-fulda-hauptstrasse"];
/** Station data the catalogue must never carry into a sitemap: prices, a brand and a street spelt apart from the slug. */
const STATION_DATA = ["1.789", "1.699", "PLANTED-BRAND", "Planted Street 9", "50667"];
/** A fuel station page's address, in any language, absolute or not. */
const FUEL_URL = /\/([a-z]{2})\/fuel\/[a-z0-9-]+/u;

let api: Server | undefined;
const asked: string[] = [];
const saved = process.env["VIAFREI_API_URL"];

beforeAll(async () => {
  api = createServer((req, res) => {
    const u = new URL(req.url ?? "/", "http://x");
    asked.push(u.pathname);
    const kind = /^\/v1\/catalogue\/([a-z]+)$/u.exec(u.pathname)?.[1];
    if (kind !== undefined) {
      const limit = Number(u.searchParams.get("limit") ?? "1000");
      const items = PLANTED.slice(0, limit).map((slug) => ({ slug, lastModified: "2026-12-01T10:00:00.000Z", price: { e5: 1.789, e10: 1.699 }, brand: "PLANTED-BRAND", street: "Planted Street 9", postcode: "50667" }));
      const meta = { requestId: "00000000-0000-0000-0000-000000000000", generatedAt: "2026-12-21T10:00:00Z", language: "de", asOf: null, freshness: [], attribution: [], notes: { condition: [], purpose: [] }, warnings: [], page: { limit, hasMore: false, nextCursor: null }, query: {} };
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: { kind, total: PLANTED.length, items }, meta }));
      return;
    }
    res.writeHead(404, { "content-type": "application/problem+json" }).end(JSON.stringify({ type: "about:blank", title: "not found", status: 404 }));
  });
  await new Promise<void>((r) => api!.listen(0, "127.0.0.1", () => r()));
  process.env["VIAFREI_API_URL"] = `http://127.0.0.1:${String((api.address() as AddressInfo).port)}`;
});

afterAll(async () => {
  await new Promise<void>((r) => (api === undefined ? r() : api.close(() => r())));
  if (saved === undefined) delete process.env["VIAFREI_API_URL"];
  else process.env["VIAFREI_API_URL"] = saved;
});

type Route = { readonly GET: (ctx: APIContext) => Response | Promise<Response> };

/** Every address a route file serves here: each live language. A parameter unknown here would leave addresses unread. */
function paramsOf(file: string): Record<string, string>[] {
  const names = [...file.matchAll(/\[([^\]]+)\]/gu)].map((m) => m[1]);
  if (names.some((n) => n !== "lang")) throw new Error(`${file}: this sweep does not know its parameters`);
  return names.length === 0 ? [{}] : LIVE_LANGS.map((l) => ({ lang: l }));
}

describe("the fuel station pages are listed by address and day alone", () => {
  const files = readdirSync(PAGES_DIR).filter((f) => /^sitemap.*\.xml\.ts$/u.test(f));

  it("reads the sitemap route files (a sweep of nothing would agree with anything), one of them for the stations and one for the towns", () => {
    expect(files.length).toBeGreaterThanOrEqual(9);
    expect(files.filter((f) => f.includes("fuel"))).toEqual(["sitemap-fuel-[lang].xml.ts", "sitemap-town-fuel-[lang].xml.ts"]);
    expect(ALL_SITEMAPS.filter((f) => f.includes("fuel"))).toEqual(["fuel", "town-fuel"].flatMap((k) => LIVE_LANGS.map((l) => `/sitemap-${k}-${l}.xml`)));
  });

  it("every sitemap every route file serves, in every language: fuel pages in their own file only, and no station data", async () => {
    const bodies: [string, string][] = [];
    for (const f of files) {
      const mod = (await import(join(PAGES_DIR, f))) as Route;
      for (const params of paramsOf(f)) {
        const res = await mod.GET({ params, request: new Request("https://viafrei.de/") } as unknown as APIContext);
        bodies.push([`${f} ${JSON.stringify(params)}`, await res.text()]);
      }
    }
    // the sweep served every route file
    expect(bodies.length).toBeGreaterThanOrEqual(files.length);
    expect(bodies.filter(([, body]) => body.includes(PLANTED[0] ?? "-")).length, "files with the planted rows").toBeGreaterThanOrEqual(2 * LIVE_LANGS.length);
    for (const [where, body] of bodies) {
      for (const d of STATION_DATA) expect(body.includes(d), `${where} carries ${d}`).toBe(false);
      expect(body, where).not.toMatch(/<(?:price|image|news|video)[\s:>]/u);
      const lang = /^sitemap-fuel-\[lang\]\.xml\.ts \{"lang":"([a-z]{2})"\}$/u.exec(where)?.[1];
      if (lang === undefined) expect(body, where).not.toMatch(FUEL_URL);
      // the whole file, so that nothing else can stand in it
      else expect(body.slice(body.indexOf("<url>")), where).toBe(`${PLANTED.map((s) => `<url><loc>https://viafrei.de/${lang}/fuel/${s}</loc><lastmod>2026-12-01</lastmod></url>`).join("")}</urlset>\n`);
    }
    expect(asked.filter((p) => /\/(?:charging|stops)$/u.test(p))).toEqual([]);
  });

  it("robots.txt names the fuel file of each language and keeps the corpus crawlers off every fuel page; llms*.txt names no fuel station URL", () => {
    const robots = robotsTxt();
    expect(robots.match(/^Sitemap: .*fuel.*$/gmu)).toEqual(["fuel", "town-fuel"].flatMap((k) => LIVE_LANGS.map((l) => `Sitemap: https://viafrei.de/sitemap-${k}-${l}.xml`)));
    for (const l of LIVE_LANGS) expect(CORPUS_DISALLOW, l).toContain(`/${l}/fuel`);
    for (const [name, txt] of [["llms.txt", llmsTxt()], ["llms-full.txt", llmsFullTxt()]] as const) {
      expect(txt.length, name).toBeGreaterThan(1000);
      expect(txt, name).not.toMatch(FUEL_URL);
      expect(txt, name).not.toContain("sitemap-fuel");
    }
  });
});
