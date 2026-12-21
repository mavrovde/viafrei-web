/**
 * #1167 S1 (data-steward 2026-11-04, the station pages' ruling): NO LIST NAMES A FUEL STATION'S PAGE. A sitemap of every
 * `/<lang>/fuel/<slug>` is the "public list of all stations we hold" the MTS-K terms forbid, each slug spelling the
 * station's brand, town and street. So no served sitemap, no robots `Sitemap:` line and no `llms*.txt` names a fuel
 * station URL or a fuel sitemap, and `/sitemap-fuel*.xml` is no route (404).
 *
 * Every sitemap route FILE under `src/pages` is driven here — in every live language and, for a part file, its first
 * parts — against a loopback API that answers EVERY catalogue (`/v1/catalogue/<kind>`) with planted fuel station
 * slugs, so a route that asked a fuel list would print fuel URLs and go red. No network beyond loopback, no provider.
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
import { llmsFullTxt, llmsTxt, robotsTxt } from "../src/site/discovery.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "pages");
const PLANTED = ["beispiel-beispielstadt-beispielweg-abcdefghij", "shell-fulda-hauptstrasse-bcdefghijk"];
/** A fuel station page's address, in any language, absolute or not. */
const FUEL_URL = /\/[a-z]{2}\/fuel\/[a-z0-9-]+/u;

let api: Server | undefined;
const asked: string[] = [];
const saved = process.env["VIAFREI_API_URL"];

beforeAll(async () => {
  api = createServer((req, res) => {
    const u = new URL(req.url ?? "/", "http://x");
    asked.push(u.pathname);
    if (u.pathname.startsWith("/v1/catalogue/")) {
      const items = PLANTED.map((slug) => ({ slug, path: `/de/fuel/${slug}`, lastmod: "2026-11-03" }));
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: { items, total: items.length }, meta: { page: { hasMore: false, nextCursor: null } } }));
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

describe("#1167 S1: no sitemap, robots line or llms*.txt names a fuel station's page", () => {
  const files = readdirSync(PAGES_DIR).filter((f) => /^sitemap.*\.xml\.ts$/u.test(f));

  it("reads the sitemap route files (a sweep of nothing would agree with anything); none is a fuel sitemap", () => {
    expect(files.length).toBeGreaterThanOrEqual(11); // #49 A: nine since the charging part files left; eleven with the charging and stop files (owner 2026-12-21)
    // the owner's order of 2026-12-21 lists the charging pages again (superseding #49 A); never a fuel page
    expect(files.filter((f) => f.includes("fuel"))).toEqual([]);
    expect(ALL_SITEMAPS.filter((p) => p.includes("fuel"))).toEqual([]);
  });

  it("every sitemap every route file serves, in every language, names no fuel station URL and no fuel sitemap", async () => {
    const bodies: [string, string][] = [];
    for (const f of files) {
      const mod = (await import(join(PAGES_DIR, f))) as Route;
      for (const params of paramsOf(f)) {
        const res = await mod.GET({ params, request: new Request("https://viafrei.de/") } as unknown as APIContext);
        bodies.push([`${f} ${JSON.stringify(params)}`, await res.text()]);
      }
    }
    for (const [where, body] of bodies) {
      expect(body, where).not.toMatch(FUEL_URL);
      expect(body, where).not.toContain("sitemap-fuel");
      for (const s of PLANTED) expect(body.includes(`/fuel/${s}`), where).toBe(false);
    }
    // the sweep served every route file
    expect(bodies.length).toBeGreaterThanOrEqual(files.length);
    // and nothing asked the API for a fuel list (the charging list is asked since the owner's order of 2026-12-21)
    expect(asked.filter((p) => /^\/v1\/(?:catalogue\/)?fuel/u.test(p))).toEqual([]);
  });

  it("robots.txt names no fuel sitemap; llms.txt and llms-full.txt name no fuel station URL", () => {
    const robots = robotsTxt();
    expect(robots).not.toContain("sitemap-fuel");
    for (const [name, txt] of [["llms.txt", llmsTxt()], ["llms-full.txt", llmsFullTxt()]] as const) {
      expect(txt.length, name).toBeGreaterThan(1000);
      expect(txt, name).not.toMatch(FUEL_URL);
      expect(txt, name).not.toContain("sitemap-fuel");
    }
  });
});
