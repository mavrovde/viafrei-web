/**
 * The fuel station pages in the sitemaps: owner ruling 2026-12-21 (supersedes #1167 S1, data-steward 2026-11-04, which
 * kept every `/<lang>/fuel/<slug>` out of every list). The fuel files list the PAGES alone: each one's address and
 * the day it last changed, never a price or any other station data the catalogue might carry; every language lists the
 * same stations as the German file, none left out (viafrei-web#358). What stays of #1167:
 * `llms*.txt` names no fuel station URL, and the corpus crawlers stay off `/<lang>/fuel` in robots.txt.
 *
 * Every sitemap route FILE under `src/pages` is driven here — in every live language and, for a part file, its first
 * parts — against a loopback API whose fuel catalogue carries planted station slugs AND planted price and station
 * fields, so a route that printed more than a page's address, or printed it in another language or another kind's
 * file, goes red. No network beyond loopback, no provider.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { APIContext } from "astro";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LIVE_LANGS } from "../src/site/pages.js";
import { ALL_SITEMAPS, SITEMAP_LANGS } from "../src/site/sitemaps.js";
import { CORPUS_DISALLOW, llmsFullTxt, llmsTxt, robotsTxt } from "../src/site/discovery.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "pages");
const PLANTED = ["aral-koeln-deutz", "shell-fulda-hauptstrasse"];
/** Station data the catalogue must never carry into a sitemap: prices, a brand and a street spelt apart from the slug. */
const STATION_DATA = ["1.789", "1.699", "PLANTED-BRAND", "Planted Street 9", "50667"];
/** A fuel station page's address, in any language, absolute or not. */
const FUEL_URL = /\/([a-z]{2})\/fuel\/[a-z0-9-]+/gu;

let api: Server | undefined;
const asked: string[] = [];
const saved = process.env["VIAFREI_API_URL"];

beforeAll(async () => {
  api = createServer((req, res) => {
    const u = new URL(req.url ?? "/", "http://x");
    asked.push(u.pathname);
    if (u.pathname === "/v1/catalogue/fuel") {
      const limit = Number(u.searchParams.get("limit") ?? "1000");
      const items = PLANTED.slice(0, limit).map((slug) => ({ slug, lastModified: "2026-12-01T10:00:00.000Z", price: { e5: 1.789, e10: 1.699 }, brand: "PLANTED-BRAND", street: "Planted Street 9", postcode: "50667" }));
      const meta = { requestId: "00000000-0000-0000-0000-000000000000", generatedAt: "2026-12-21T10:00:00Z", language: "de", asOf: null, freshness: [], attribution: [], notes: { condition: [], purpose: [] }, warnings: [], page: { limit, hasMore: false, nextCursor: null }, query: {} };
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: { kind: "fuel", total: PLANTED.length, items }, meta }));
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

/** Every address a route file serves here: each live language, and parts 1–2 of a part file. */
function paramsOf(file: string): Record<string, string>[] {
  // a parted kind's `[file]`: its index and its first two parts in each language
  if (file.includes("[file]")) return LIVE_LANGS.flatMap((l) => [l, `${l}-1`, `${l}-2`].map((f) => ({ file: f })));
  const langs = file.includes("[lang]") ? LIVE_LANGS.map((l) => ({ lang: l })) : [{}];
  return file.includes("[part]") ? langs.flatMap((p) => ["1", "2"].map((part) => ({ ...p, part }))) : langs;
}

describe("owner ruling 2026-12-21 (supersedes #1167 S1): the fuel station pages are listed by address alone", () => {
  const files = readdirSync(PAGES_DIR).filter((f) => /^sitemap.*\.xml\.ts$/u.test(f));

  it("reads the sitemap route files (a sweep of nothing would agree with anything); one is the fuel route, declared in every language", () => {
    expect(files.length).toBeGreaterThanOrEqual(12); // eleven with the charging and stop files, twelve with the fuel file (owner ruling 2026-12-21)
    expect(files.filter((f) => f.includes("fuel"))).toEqual(["sitemap-fuel-[file].xml.ts"]);
    expect(ALL_SITEMAPS.filter((p) => p.includes("fuel"))).toEqual(SITEMAP_LANGS.map((l) => `/sitemap-fuel-${l}.xml`));
  });

  it("every sitemap every route file serves, in every language: fuel pages only in the fuel parts, addresses and lastmod alone", async () => {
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
    const listed: string[] = [];
    for (const [where, body] of bodies) {
      for (const d of STATION_DATA) expect(body.includes(d), `${where} carries ${d}`).toBe(false);
      expect(body, where).not.toMatch(/<(?:price|image|news|video)[\s:>]/u);
      const fuelPart = /^sitemap-fuel-\[file\]\.xml\.ts \{"file":"([a-z]{2})-\d+"\}$/u.exec(where);
      const pages = [...body.matchAll(FUEL_URL)];
      if (fuelPart === null) expect(pages.map((p) => p[0]), where).toEqual([]);
      else for (const p of pages) expect(p[1], where).toBe(fuelPart[1]);
      listed.push(...pages.map((p) => p[0]));
    }
    // the parts list every planted page, each once per language
    expect([...new Set(listed)].sort()).toEqual(SITEMAP_LANGS.flatMap((l) => PLANTED.map((s) => `/${l}/fuel/${s}`)).sort());
    expect(asked.filter((p) => p === "/v1/catalogue/fuel").length).toBeGreaterThan(0);
  });

  it("every language lists the stations the German file lists, each once and none left out: an address and a day, nothing else", async () => {
    const { GET } = (await import(join(PAGES_DIR, "sitemap-fuel-[file].xml.ts"))) as Route;
    const listOf = async (l: string): Promise<string[]> => {
      const xml = await (await GET({ params: { file: `${l}-1` }, request: new Request("https://viafrei.de/") } as unknown as APIContext)).text();
      return [...xml.matchAll(/<url>(.*?)<\/url>/gsu)].map((u) => (u[1] ?? "").replace(/\s+/gu, "").replace(`<loc>https://viafrei.de/${l}/`, "<loc>"));
    };
    const german = await listOf("de");
    expect(german).toEqual(PLANTED.map((s) => `<loc>fuel/${s}</loc><lastmod>2026-12-01</lastmod>`));
    for (const l of SITEMAP_LANGS) expect(await listOf(l), l).toEqual(german);
  });

  it("robots.txt names the fuel index in every language and keeps the corpus crawlers off every fuel page; llms*.txt names no fuel station URL", () => {
    const robots = robotsTxt();
    expect(robots.match(/^Sitemap: .*fuel.*$/gmu)).toEqual(SITEMAP_LANGS.map((l) => `Sitemap: https://viafrei.de/sitemap-fuel-${l}.xml`));
    for (const l of LIVE_LANGS) expect(CORPUS_DISALLOW, l).toContain(`/${l}/fuel`);
    for (const [name, txt] of [["llms.txt", llmsTxt()], ["llms-full.txt", llmsFullTxt()]] as const) {
      expect(txt.length, name).toBeGreaterThan(1000);
      expect(txt, name).not.toMatch(FUEL_URL);
      expect(txt, name).not.toContain("sitemap-fuel");
    }
  });
});
