/**
 * The parted sitemaps (owner 2026-12-21; `src/lib/sitemap-parts.ts`, the rule in `src/site/sitemaps.ts`): the charging
 * and fuel station pages (owner order and ruling 2026-12-21, which supersedes #1167 S1) in de and en, read from GET /v1/catalogue/{kind} on the API mock (the
 * kind `stops` is in the API's contract and the mock serves it, and the site never reads it: the owner's rule of 2026-11-15 stands, a sitemap lists only a
 * stop with a scheduled departure, and the catalogue has no departure filter). Each kind file is an index of numbered urlset parts, the
 * site's index names the parts and never a kind index, a part is one catalogue page, a part past the last is a 404,
 * a list not given is the held body else the 503, never an empty urlset. No stops sitemap exists (the last describe;
 * the stop page stays `noindex, follow`: `station-stop-render.test.ts`).
 */
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { APIContext } from "astro";
import { clearHeldSitemaps, heldSitemaps } from "../src/lib/sitemap-held.js";
import { clearSitemapApiCache } from "../src/lib/sitemap-api.js";
import { SITEMAP_PART_MAX_BYTES, SITEMAP_PART_MAX_URLS, SITEMAP_PARTS_STORE_BYTES, clearSitemapParts, forgetPartsCacheForTest, partCountOf, partEntriesOf, partFileOf, partPathOf, sitemapPart, sitemapPartedIndex, sitemapPartsCache, warmParted } from "../src/lib/sitemap-parts.js";
import { ALL_SITEMAPS, SITEMAP_LANGS, SITEMAP_PART_KINDS, partSitemap, partedSitemap, type SitemapPartKind } from "../src/site/sitemaps.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { SLUG_MAX } from "../src/site/slug.js";
import { robotsBody } from "../src/pages/robots.txt.js";
import { GET as chargingRoute } from "../src/pages/sitemap-charging-[file].xml.js";
import { GET as fuelRoute } from "../src/pages/sitemap-fuel-[file].xml.js";
import { GET as indexRoute } from "../src/pages/sitemap-index.xml.js";
import { API_BASE, createApiMock, problem, type ApiMock, type MockReply } from "./api-mock.js";

type Row = { slug: string; lastModified: string | null };
const ROWS: Readonly<Record<SitemapPartKind | "stops", readonly Row[]>> = {
  charging: [
    { slug: "ionity-koeln-aachener-strasse", lastModified: "2026-12-01T00:00:00.000Z" },
    { slug: "enbw-bonn-hbf", lastModified: null },
    { slug: "stadtwerke-muenster-ring", lastModified: "2026-12-03T00:00:00.000Z" },
    { slug: "aral-pulse-a1-raststaette", lastModified: "2026-11-20T00:00:00.000Z" },
    { slug: "tesla-hilden", lastModified: "2026-12-02T00:00:00.000Z" },
  ],
  fuel: [{ slug: "aral-koeln-deutz", lastModified: "2026-12-01T17:20:00.000Z" }, { slug: "shell-bonn-sued", lastModified: null }],
  stops: [
    { slug: "koeln-hbf/de-05315-11201", lastModified: "2026-11-30T23:30:00.000Z" },
    { slug: "koeln-hbf/de-05315-11202", lastModified: null },
    { slug: "aachen-hbf/de-05334-1001", lastModified: "2026-12-01T10:00:00.000Z" },
  ],
};

const locs = (xml: string): string[] => [...xml.matchAll(/<loc>([^<]+)<\/loc>/gu)].map((m) => m[1] ?? "");
const days = (xml: string): string[] => [...xml.matchAll(/<lastmod>([^<]+)<\/lastmod>/gu)].map((m) => m[1] ?? "");

/** The catalogue in its shape: `limit` records from the offset cursor, the page's own next cursor. */
const catalogueReply = (rows: Readonly<Record<string, readonly Row[]>>, over: { short?: boolean } = {}) => (url: URL): MockReply => {
  const kind = url.pathname.split("/").at(-1) ?? "";
  const all = rows[kind];
  if (all === undefined) return problem(404, "not-found");
  const from = Number(url.searchParams.get("cursor") ?? "0");
  const limit = Number(url.searchParams.get("limit") ?? "1000");
  const items = all.slice(from, from + limit).slice(0, over.short === true ? -1 : undefined);
  const more = from + limit < all.length;
  return { status: 200, body: { data: { kind, total: all.length, items }, meta: { requestId: "00000000-0000-0000-0000-000000000000", generatedAt: "2026-12-01T19:00:00Z", language: "de", asOf: null, freshness: [], attribution: [], notes: { condition: [], purpose: [] }, warnings: [], page: { limit, hasMore: more, nextCursor: more ? String(from + limit) : null }, query: {} } } };
};

let m: ApiMock;
let respond: (url: URL) => MockReply;
beforeEach(() => {
  respond = catalogueReply(ROWS);
  m = createApiMock({ respond: { listCatalogue: (u) => respond(u) } });
  clearSitemapParts();
  clearSitemapApiCache();
  clearHeldSitemaps();
  vi.stubEnv("VIAFREI_API_URL", API_BASE);
  vi.stubGlobal("fetch", (u: string, init: { headers: Record<string, string>; signal: AbortSignal }) => m.fetch(u, init));
});
afterEach(() => {
  m.assertClean();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  clearSitemapParts();
  clearSitemapApiCache();
  clearHeldSitemaps();
});
const ctx = (file: string): APIContext => ({ params: { file } }) as unknown as APIContext;
const text = async (r: Response | Promise<Response>): Promise<{ status: number; text: string; degraded: string | null; retry: string | null }> => {
  const res = await r;
  return { status: res.status, text: await res.text(), degraded: res.headers.get("x-vf-degraded"), retry: res.headers.get("retry-after") };
};

describe("the parted files' shape", () => {
  it("the settings: at most the protocol's 50,000 addresses and 50 MB a part, and a cache of their own", () => {
    expect(SITEMAP_PART_MAX_URLS).toBe(20_000);
    expect(SITEMAP_PART_MAX_BYTES).toBe(52_428_800);
    expect(sitemapPartsCache(API_BASE).stats().budgetBytes).toBeLessThanOrEqual(SITEMAP_PARTS_STORE_BYTES);
    expect(sitemapPartsCache(API_BASE)).toBe(sitemapPartsCache(API_BASE));
  });

  it("the byte bound holds by construction: the longest entry a part can carry, 50,000 times, is under 50 MB", () => {
    const longest = `<url><loc>https://viafrei.de/en/fuel/${"a".repeat(SLUG_MAX)}</loc><lastmod>2026-12-01</lastmod></url>`;
    const energy = `<url><loc>https://viafrei.de/en/charging/${"a".repeat(SLUG_MAX)}</loc><lastmod>2026-12-01</lastmod></url>`;
    expect(Math.max(longest.length, energy.length) * 50_000).toBeLessThan(52_428_800);
  });

  it("robots.txt names each kind index in de and en; a part and another language are never named", () => {
    const lines = robotsBody({}).split("\n").filter((l) => l.startsWith("Sitemap: "));
    for (const k of SITEMAP_PART_KINDS) for (const l of SITEMAP_LANGS) expect(lines).toContain(`Sitemap: https://viafrei.de${partedSitemap(k, l)}`);
    expect(lines.filter((l) => /-\d+\.xml$/u.test(l))).toEqual([]);
    expect(ALL_SITEMAPS.filter((p) => /charging|fuel|stops/u.test(p))).toHaveLength(4);
    // owner ruling 2026-12-21 (supersedes #1167 S1): the fuel kind index in de and en, like the others
    expect(ALL_SITEMAPS.filter((p) => /fuel/u.test(p))).toEqual(["/sitemap-fuel-de.xml", "/sitemap-fuel-en.xml"]);
    // a part's address never reads as an index (the submission tool refuses a urlset named so)
    expect(partSitemap("fuel", "de", 3)).toBe("/sitemap-fuel-de-3.xml");
    expect(partSitemap("fuel", "de", 3)).not.toMatch(/index/u);
  });

  it("the file names a parted route takes: <lang> or <lang>-<n>, n from 1, no leading zero", () => {
    expect(partFileOf("de")).toEqual({ lang: "de", n: 0 });
    expect(partFileOf("en-12")).toEqual({ lang: "en", n: 12 });
    for (const bad of ["de-0", "de-01", "de-x", "de-", "deu", "", "de-1-2", "DE"]) expect(partFileOf(bad), bad).toBeNull();
  });

  it("a record's page: the energy pages by their slug; a slug no page takes is skipped", () => {
    expect(partPathOf("charging", "enbw-bonn-hbf")?.("de")).toBe("/de/charging/enbw-bonn-hbf");
    expect(partPathOf("fuel", "aral-koeln-deutz")?.("en")).toBe("/en/fuel/aral-koeln-deutz");
    for (const [kind, slug] of [["charging", "Bad Slug"], ["fuel", "station-12345-x"]] as const) expect(partPathOf(kind, slug), `${kind} ${slug}`).toBeNull();
    const e = partEntriesOf("charging", [{ slug: "Bad Slug", lastModified: null }, ...ROWS.charging]);
    expect(e.map((x) => x.pathOf("de"))).toEqual(ROWS.charging.map((r) => `/de/charging/${r.slug}`));
    expect(e.map((x) => x.day)).toEqual(["2026-12-01", null, "2026-12-03", "2026-11-20", "2026-12-02"]);
    expect(partCountOf(5, 2)).toBe(3);
    expect(partCountOf(4, 2)).toBe(2);
  });
});

describe("parts and kind indexes from the catalogue", () => {
  it("parts split at the limit, in the catalogue's order, address and lastmod only; the kind index names each part", async () => {
    const p1 = await text(sitemapPart("charging", "de", 1, API_BASE, 2));
    const p2 = await text(sitemapPart("charging", "de", 2, API_BASE, 2));
    const p3 = await text(sitemapPart("charging", "de", 3, API_BASE, 2));
    expect([p1.status, p2.status, p3.status]).toEqual([200, 200, 200]);
    expect([...locs(p1.text), ...locs(p2.text), ...locs(p3.text)]).toEqual(ROWS.charging.map((r) => `https://viafrei.de/de/charging/${r.slug}`));
    expect(p1.text).toMatch(/^<\?xml[^>]*>\n<urlset /u);
    expect(p1.text).not.toContain("hreflang");
    expect(days(p1.text)).toEqual(["2026-12-01"]);
    // past the last part: a 404, never an empty urlset
    expect((await sitemapPart("charging", "de", 4, API_BASE, 2)).status).toBe(404);
    const idx = await text(sitemapPartedIndex("charging", "de", API_BASE, 2));
    expect(idx.status).toBe(200);
    expect(idx.text).toMatch(/<sitemapindex /u);
    expect(locs(idx.text)).toEqual([1, 2, 3].map((n) => `https://viafrei.de${partSitemap("charging", "de", n)}`));
    // each part dated by the newest day of the body built for it
    expect(days(idx.text)).toEqual(["2026-12-01", "2026-12-03", "2026-12-02"]);
    expect(idx.text).toMatch(/sitemap-charging-de-2\.xml<\/loc><lastmod>2026-12-03/u);
  });

  it("the routes: a kind index and its parts in de and en; fuel served like the others (owner ruling 2026-12-21, supersedes #1167 S1), the pages' addresses alone", async () => {
    expect(SITEMAP_PART_KINDS).toEqual(["charging", "fuel"]);
    const idx = await text(fuelRoute(ctx("en")) as Promise<Response>);
    expect(locs(idx.text)).toEqual(["https://viafrei.de/sitemap-fuel-en-1.xml"]);
    const part = await text(fuelRoute(ctx("en-1")) as Promise<Response>);
    expect(days(part.text)).toEqual(["2026-12-01"]);
    expect(locs(part.text)).toEqual(["https://viafrei.de/en/fuel/aral-koeln-deutz", "https://viafrei.de/en/fuel/shell-bonn-sued"]);
    expect(part.text).not.toMatch(/tankerk(?:ö|oe)nig|MTS-K|fuel-price|\be10\b|diesel|price/iu);
    expect((await chargingRoute(ctx("de-2")) as Response).status).toBe(404);
  });

  it("another language, part 0, a leading zero or no number answer 404 before the API is asked", async () => {
    for (const r of [chargingRoute, fuelRoute]) for (const f of ["fr", "fr-1", "xx", "de-0", "de-01", "de-a", ""]) expect(((await r(ctx(f))) as Response).status, f).toBe(404);
    expect(m.calls).toEqual([]);
  });

  it("the site's index names every part of every kind directly, never a kind index (no nesting)", async () => {
    const r = await text(indexRoute(ctx("de")) as Promise<Response>);
    const named = locs(r.text);
    for (const k of SITEMAP_PART_KINDS) {
      for (const l of SITEMAP_LANGS) {
        expect(named).toContain(`https://viafrei.de${partSitemap(k, l, 1)}`);
        expect(named).not.toContain(`https://viafrei.de${partedSitemap(k, l)}`);
      }
    }
    expect(named.filter((u) => /fuel/u.test(u))).toEqual(["https://viafrei.de/sitemap-fuel-de-1.xml", "https://viafrei.de/sitemap-fuel-en-1.xml"]);
    expect(named.filter((u) => /charging|fuel/u.test(u)).every((u) => /-(?:de|en)-[1-9]\d*\.xml$/u.test(u))).toBe(true);
  });

  it("the site's index with no catalogue leaves out the kinds it never read; once read, they stay named", async () => {
    respond = () => problem(503, "unavailable");
    expect(locs((await text(indexRoute(ctx("de")) as Promise<Response>)).text).filter((u) => /charging|fuel/u.test(u))).toEqual([]);
    respond = catalogueReply(ROWS);
    expect((await text(indexRoute(ctx("de")) as Promise<Response>)).text).toContain("sitemap-fuel-en-1.xml");
    clearSitemapApiCache();
    respond = () => problem(503, "unavailable");
    expect((await text(indexRoute(ctx("de")) as Promise<Response>)).text).toContain("sitemap-fuel-en-1.xml");
  });
});

describe("never an empty urlset", () => {
  it("the API failing: the 503 with Retry-After, then after one good build the held body (degraded)", async () => {
    respond = () => problem(503, "unavailable");
    expect(await text(chargingRoute(ctx("de-1")) as Promise<Response>)).toMatchObject({ status: 503, retry: "300" });
    expect(await text(chargingRoute(ctx("de")) as Promise<Response>)).toMatchObject({ status: 503, retry: "300" });
    respond = catalogueReply(ROWS);
    const part = await text(chargingRoute(ctx("de-1")) as Promise<Response>);
    const idx = await text(chargingRoute(ctx("de")) as Promise<Response>);
    expect([part.status, idx.status]).toEqual([200, 200]);
    clearSitemapParts();
    respond = () => problem(503, "unavailable");
    expect(await text(chargingRoute(ctx("de-1")) as Promise<Response>)).toMatchObject({ status: 200, text: part.text, degraded: "1" });
    expect(await text(chargingRoute(ctx("de")) as Promise<Response>)).toMatchObject({ status: 200, text: idx.text, degraded: "1" });
  });

  it.each([
    ["an empty list", () => catalogueReply({ ...ROWS, charging: [] })],
    ["a short page", () => catalogueReply(ROWS, { short: true })],
    ["a page of another kind", () => (u: URL): MockReply => {
      const r = catalogueReply(ROWS)(u);
      (r.body as { data: { kind: string } }).data.kind = "fuel";
      return r;
    }],
    ["only slugs no page takes", () => catalogueReply({ ...ROWS, charging: [{ slug: "Bad Slug", lastModified: null }] })],
  ] as const)("%s: no part and no index, the 503", async (_, reply) => {
    respond = reply();
    expect((await chargingRoute(ctx("en-1")) as Response).status).toBe(503);
    if (_ !== "only slugs no page takes") expect((await chargingRoute(ctx("en")) as Response).status).toBe(503);
  });

  it("a part over the byte bound is no file", async () => {
    vi.resetModules();
    vi.stubEnv("WEB_SITEMAP_PART_MAX_BYTES", "5242880");
    const letter = (n: number): string => String.fromCharCode(97 + (n % 26));
    const big = Array.from({ length: 45_000 }, (_, i) => ({ slug: `ladepunkt-${"x".repeat(58)}-${letter(i)}${letter(i / 26)}${letter(i / 676)}${letter(i / 17_576)}`, lastModified: null }));
    respond = catalogueReply({ charging: big });
    const fresh = await import("../src/lib/sitemap-parts.js");
    expect(fresh.SITEMAP_PART_MAX_BYTES).toBe(5_242_880);
    expect((await fresh.sitemapPart("charging", "de", 1, API_BASE, 45_000)).status).toBe(503);
    // the same list in parts under the bound is served
    expect((await fresh.sitemapPart("charging", "de", 1, API_BASE, 20_000)).status).toBe(200);
    fresh.clearSitemapParts();
  });

  it("the warm-up builds a kind's index and every part its total gives", async () => {
    expect(await warmParted("charging", "en", API_BASE, 2)).toEqual({ files: 4, held: 4 });
    respond = () => problem(503, "unavailable");
    clearSitemapParts();
    expect(await warmParted("fuel", "en", API_BASE, 2)).toEqual({ files: 1, held: 0 });
  });
});

describe("de and en only (owner 2026-12-21)", () => {
  const others = LIVE_LANGS.filter((l) => !SITEMAP_LANGS.includes(l));

  it("every other live language: the kind index and its parts answer 404 before the API is asked", async () => {
    expect(others.length).toBeGreaterThan(0);
    for (const [name, route] of [["charging", chargingRoute], ["fuel", fuelRoute]] as const)
      for (const l of others) for (const f of [l, `${l}-1`, `${l}-2`]) expect(((await route(ctx(f))) as Response).status, `${name} ${f}`).toBe(404);
    expect(m.calls).toEqual([]);
  });

  it("robots.txt and the site's index name no file of another language", async () => {
    const robots = robotsBody({});
    const index = await text(indexRoute(ctx("de")) as Promise<Response>);
    expect(index.status).toBe(200);
    for (const kind of SITEMAP_PART_KINDS) {
      for (const l of SITEMAP_LANGS) {
        expect(robots).toContain(`Sitemap: https://viafrei.de${partedSitemap(kind, l)}`);
        expect(locs(index.text)).toContain(`https://viafrei.de${partSitemap(kind, l, 1)}`);
      }
      for (const l of others) {
        expect(robots, `${kind} ${l}`).not.toMatch(new RegExp(`sitemap-${kind}-${l}[-.]`, "u"));
        expect(index.text, `${kind} ${l}`).not.toMatch(new RegExp(`sitemap-${kind}-${l}[-.]`, "u"));
      }
    }
  });
});

describe("a part past the end never reaches the API (security review 2026-12-21)", () => {
  /** The catalogue reads the mock answered: each one's limit and cursor. */
  const reads = (): { limit: string | null; cursor: string | null }[] =>
    m.calls.map((c) => new URL(String(c.url))).map((u) => ({ limit: u.searchParams.get("limit"), cursor: u.searchParams.get("cursor") }));
  const onlyTotalReads = (): boolean => reads().every((r) => r.limit === "1" && r.cursor === null);

  it("with a total known: a 404 before any read, nothing cached, nothing held", async () => {
    expect((await sitemapPart("charging", "de", 1, API_BASE, 2)).status).toBe(200);
    const held = heldSitemaps().lists;
    // the copies expired: what is left is the total this process read
    forgetPartsCacheForTest();
    m.calls.length = 0;
    for (const n of [4, 99, 999_999]) expect((await chargingRoute(ctx(`de-${String(n)}`)) as Response).status, String(n)).toBe(404);
    expect(m.calls).toEqual([]);
    expect(sitemapPartsCache(API_BASE).stats().entries).toBe(0);
    expect(heldSitemaps().lists).toBe(held);
  });

  it("with no total known: the one-record read of the total alone, then the 404; nothing else cached or held", async () => {
    for (const n of [4, 99, 999_999]) expect((await sitemapPart("charging", "de", n, API_BASE, 2)).status, String(n)).toBe(404);
    expect(reads()).toEqual([{ limit: "1", cursor: null }]);
    expect(sitemapPartsCache(API_BASE).stats().entries).toBe(1);
    expect(heldSitemaps().lists).toBe(0);
  });

  it("with no total given: the 503, the offset never asked", async () => {
    respond = () => problem(503, "unavailable");
    expect(await text(chargingRoute(ctx("en-999999")) as Promise<Response>)).toMatchObject({ status: 503, retry: "300" });
    expect(onlyTotalReads()).toBe(true);
    expect(heldSitemaps().lists).toBe(0);
  });

  it("an in-range part is still read and built after the guard", async () => {
    expect((await sitemapPart("charging", "de", 3, API_BASE, 2)).status).toBe(200);
    expect(reads()).toEqual([{ limit: "1", cursor: null }, { limit: "2", cursor: "4" }]);
  });

  // The guard's two steps were proven by mutation (2026-12-21, by hand on the source, then restored): with
  // `lastTotals.get(kind)` read as undefined, the first test above goes red (the expired cache asks the API again);
  // with the total's read skipped (`if (known === undefined)` false), the second and third go red (the offset past the
  // list is asked and cached). No switch for it is kept in the source.
});

describe("no stops sitemap (the owner's rule of 2026-11-15, #1310 option a, stands)", () => {
  it("the stops kind is no parted kind, has no route file, and robots.txt, the site's index and ALL_SITEMAPS name none", async () => {
    expect(SITEMAP_PART_KINDS as readonly string[]).not.toContain("stops");
    expect(readdirSync(fileURLToPath(new URL("../src/pages", import.meta.url))).filter((f) => /^sitemap-stops/u.test(f))).toEqual([]);
    expect(ALL_SITEMAPS.filter((p) => /stops/u.test(p))).toEqual([]);
    expect(robotsBody({})).not.toMatch(/sitemap-stops/u);
    expect(locs((await text(indexRoute(ctx("de")) as Promise<Response>)).text).filter((u) => /stops/u.test(u))).toEqual([]);
    // the catalogue's `stops` kind is never read, whatever the API holds
    expect(m.calls.map((c) => String(c.url)).filter((u) => /catalogue\/stops/u.test(u))).toEqual([]);
  });
});

// the stop page stays `noindex, follow`, shown on the rendered page: test/station-stop-render.test.ts
