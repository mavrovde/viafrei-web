/**
 * The parted sitemaps (owner 2026-12-21; `src/lib/sitemap-parts.ts`, the rule in `src/site/sitemaps.ts`): the charging
 * fuel station (owner ruling 2026-12-21, supersedes #1167 S1) and stop pages in every language, read from GET /v1/catalogue/{kind} on the API mock (the kinds `fuel` and `stops`
 * are proposed: a SYNTHETIC answer in the catalogue's shape). Each kind file is an index of numbered urlset parts, the
 * site's index names the parts and never a kind index, a part is one catalogue page, a part past the last is a 404,
 * a list not given is the held body else the 503, never an empty urlset (the stop page's indexability:
 * `station-stop-render.test.ts`).
 */
import { clearSiteApiCache } from "../src/home/from-api.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { APIContext } from "astro";
import { clearHeldSitemaps, heldSitemaps, sitemapOutdated } from "../src/lib/sitemap-held.js";
import { clearSitemapApiCache } from "../src/lib/sitemap-api.js";
import { SITEMAP_PART_MAX_BYTES, SITEMAP_PART_MAX_URLS, SITEMAP_PARTS_STORE_BYTES, clearSitemapParts, forgetPartsCacheForTest, partCountOf, partEntriesOf, partFileOf, partPathOf, sitemapPart, sitemapPartedIndex, sitemapPartsCache, warmParted } from "../src/lib/sitemap-parts.js";
import { ALL_SITEMAPS, SITEMAP_LANGS, SITEMAP_PART_KINDS, partSitemap, partedSitemap, type SitemapPartKind } from "../src/site/sitemaps.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { stationStopPath } from "../src/features/station/stops.js";
import { SLUG_MAX } from "../src/site/slug.js";
import { robotsBody } from "../src/pages/robots.txt.js";
import { GET as chargingRoute } from "../src/pages/sitemap-charging-[file].xml.js";
import { GET as fuelRoute } from "../src/pages/sitemap-fuel-[file].xml.js";
import { GET as stopsRoute } from "../src/pages/sitemap-stops-[file].xml.js";
import { GET as indexRoute } from "../src/pages/sitemap-index.xml.js";
import { API_BASE, createApiMock, problem, type ApiMock, type MockReply } from "./api-mock.js";

type Row = { slug: string; lastModified: string | null };
const ROWS: Readonly<Record<SitemapPartKind, readonly Row[]>> = {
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
  clearSiteApiCache();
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
  clearSiteApiCache();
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
    const station = "a".repeat(SLUG_MAX);
    const key = `de-12345-${"x".repeat(60)}`;
    const longest = `<url><loc>https://viafrei.de${stationStopPath("de", station, key)}</loc><lastmod>2026-12-01</lastmod></url>`;
    const energy = `<url><loc>https://viafrei.de/en/charging/${"a".repeat(SLUG_MAX)}</loc><lastmod>2026-12-01</lastmod></url>`;
    expect(Math.max(longest.length, energy.length) * 50_000).toBeLessThan(52_428_800);
  });

  it("robots.txt names each kind index in every language; a part is never named", () => {
    const lines = robotsBody({}).split("\n").filter((l) => l.startsWith("Sitemap: "));
    for (const k of SITEMAP_PART_KINDS) for (const l of SITEMAP_LANGS) expect(lines).toContain(`Sitemap: https://viafrei.de${partedSitemap(k, l)}`);
    expect(lines.filter((l) => /-\d+\.xml$/u.test(l))).toEqual([]);
    expect(ALL_SITEMAPS.filter((p) => /charging|fuel|stops/u.test(p))).toHaveLength(3 * LIVE_LANGS.length);
    // owner ruling 2026-12-21 (supersedes #1167 S1): the fuel kind index, like the others
    expect(ALL_SITEMAPS.filter((p) => /fuel/u.test(p))).toEqual(LIVE_LANGS.map((l) => `/sitemap-fuel-${l}.xml`));
    // a part's address never reads as an index (the submission tool refuses a urlset named so)
    expect(partSitemap("stops", "de", 3)).toBe("/sitemap-stops-de-3.xml");
    expect(partSitemap("stops", "de", 3)).not.toMatch(/index/u);
  });

  it("the file names a parted route takes: <lang> or <lang>-<n>, n from 1, no leading zero", () => {
    expect(partFileOf("de")).toEqual({ lang: "de", n: 0 });
    expect(partFileOf("en-12")).toEqual({ lang: "en", n: 12 });
    for (const bad of ["de-0", "de-01", "de-x", "de-", "deu", "", "de-1-2", "DE"]) expect(partFileOf(bad), bad).toBeNull();
  });

  it("a record's page: the energy pages by their slug, a stop under its station; a slug no page takes is skipped", () => {
    expect(partPathOf("charging", "enbw-bonn-hbf")?.("de")).toBe("/de/charging/enbw-bonn-hbf");
    expect(partPathOf("fuel", "aral-koeln-deutz")?.("en")).toBe("/en/fuel/aral-koeln-deutz");
    expect(partPathOf("stops", "koeln-hbf/de-05315-11201")?.("en")).toBe(stationStopPath("en", "koeln-hbf", "de-05315-11201"));
    for (const [kind, slug] of [["charging", "Bad Slug"], ["fuel", "station-12345-x"], ["stops", "koeln-hbf"], ["stops", "koeln-hbf/not-a-key"], ["stops", "koeln-hbf/de-05315-1/x"], ["stops", "Köln/de-05315-1"]] as const) expect(partPathOf(kind, slug), `${kind} ${slug}`).toBeNull();
    const e = partEntriesOf("stops", [{ slug: "koeln-hbf", lastModified: null }, ...ROWS.stops]);
    expect(e.map((x) => x.pathOf("de"))).toEqual(ROWS.stops.map((r) => stationStopPath("de", r.slug.split("/")[0]!, r.slug.split("/")[1]!)));
    expect(e.map((x) => x.day)).toEqual(["2026-11-30", null, "2026-12-01"]);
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

  it("the routes: a kind index and its parts; fuel served like the others (owner ruling 2026-12-21, supersedes #1167 S1), the pages' addresses alone", async () => {
    expect(SITEMAP_PART_KINDS).toEqual(["charging", "fuel", "stops"]);
    const idx = await text(fuelRoute(ctx("en")) as Promise<Response>);
    expect(locs(idx.text)).toEqual(["https://viafrei.de/sitemap-fuel-en-1.xml"]);
    const part = await text(fuelRoute(ctx("en-1")) as Promise<Response>);
    expect(days(part.text)).toEqual(["2026-12-01"]);
    expect(locs(part.text)).toEqual(["https://viafrei.de/en/fuel/aral-koeln-deutz", "https://viafrei.de/en/fuel/shell-bonn-sued"]);
    expect(part.text).not.toMatch(/tankerk(?:ö|oe)nig|MTS-K|fuel-price|\be10\b|diesel|price/iu);
    const stops = await text(stopsRoute(ctx("de-1")) as Promise<Response>);
    expect(locs(stops.text)).toContain("https://viafrei.de/de/station/koeln-hbf/stop/de-05315-11201");
    expect((await chargingRoute(ctx("de-2")) as Response).status).toBe(404);
  });

  it("no language of the site, part 0, a leading zero or no number answer 404 before the API is asked", async () => {
    for (const r of [chargingRoute, fuelRoute, stopsRoute]) for (const f of ["xx", "xx-1", "de-0", "de-01", "de-a", ""]) expect(((await r(ctx(f))) as Response).status, f).toBe(404);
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
    expect(named.filter((u) => /fuel/u.test(u))).toEqual(LIVE_LANGS.map((l) => `https://viafrei.de/sitemap-fuel-${l}-1.xml`));
    expect(named.filter((u) => /charging|fuel|stops/u.test(u)).every((u) => /-[a-z]{2}-[1-9]\d*\.xml$/u.test(u))).toBe(true);
  });

  it("the site's index is never a shorter one: the 503 while a kind's total was never read, then the last totals", async () => {
    const index = () => text(indexRoute(ctx("de")) as Promise<Response>);
    const whole = catalogueReply(ROWS);
    // one kind alone that never answered is enough
    for (const kind of SITEMAP_PART_KINDS) {
      respond = (u) => (u.pathname.endsWith(`/${kind}`) ? problem(503, "unavailable") : whole(u));
      expect(await index(), kind).toMatchObject({ status: 503, retry: "300" });
      clearSitemapParts();
    }
    respond = whole;
    const good = await index();
    expect(good.text).toContain("sitemap-stops-en-1.xml");
    clearSitemapApiCache();
    clearSiteApiCache();
    respond = () => problem(503, "unavailable");
    expect(locs((await index()).text)).toEqual(locs(good.text));
    // a process that lost its totals, but not its files, answers with the last index
    clearSitemapParts();
    expect(await index()).toMatchObject({ status: 200, text: expect.stringContaining("sitemap-stops-en-1.xml") as string, degraded: "1" });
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
    sitemapOutdated();
    respond = () => problem(503, "unavailable");
    expect(await text(chargingRoute(ctx("de-1")) as Promise<Response>)).toMatchObject({ status: 200, text: part.text, degraded: "1" });
    expect(await text(chargingRoute(ctx("de")) as Promise<Response>)).toMatchObject({ status: 200, text: idx.text, degraded: "1" });
  });

  it.each([
    ["an empty list", () => catalogueReply({ ...ROWS, stops: [] })],
    ["a short page", () => catalogueReply(ROWS, { short: true })],
    ["a page of another kind", () => (u: URL): MockReply => {
      const r = catalogueReply(ROWS)(u);
      (r.body as { data: { kind: string } }).data.kind = "charging";
      return r;
    }],
    ["only slugs no page takes", () => catalogueReply({ ...ROWS, stops: [{ slug: "koeln-hbf", lastModified: null }] })],
  ] as const)("%s: no part and no index, the 503", async (_, reply) => {
    respond = reply();
    expect((await stopsRoute(ctx("en-1")) as Response).status).toBe(503);
    if (_ !== "only slugs no page takes") expect((await stopsRoute(ctx("en")) as Response).status).toBe(503);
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
    expect(await warmParted("charging", API_BASE, 2)).toEqual({ files: 4, held: 4 });
    respond = () => problem(503, "unavailable");
    clearSitemapParts();
    expect(await warmParted("fuel", API_BASE, 2)).toEqual({ files: 1, held: 0 });
  });
});

describe("every language from one reading (viafrei-web#358)", () => {
  it("each language's parts list the same pages under its own prefix, for the requests of one", async () => {
    await warmParted("charging", API_BASE, 2);
    // the total and the three parts
    const asked = m.calls.length;
    expect(asked).toBe(4);
    // the parts, and the kind index the warm-up wrote
    const lists = heldSitemaps().lists;
    expect(lists).toBe(4);
    forgetPartsCacheForTest();
    for (const l of LIVE_LANGS) {
      const parts = await Promise.all([1, 2, 3].map((n) => text(sitemapPart("charging", l, n, API_BASE, 2))));
      expect(parts.map((p) => [p.status, p.degraded]), l).toEqual([[200, null], [200, null], [200, null]]);
      expect(parts.flatMap((p) => locs(p.text)), l).toEqual(ROWS.charging.map((r) => `https://viafrei.de/${l}/charging/${r.slug}`));
    }
    expect(m.calls).toHaveLength(asked);
    expect(heldSitemaps().lists).toBe(lists);
  });

  it("robots.txt and the site's index name every language's files", async () => {
    const robots = robotsBody({});
    const index = await text(indexRoute(ctx("de")) as Promise<Response>);
    expect(index.status).toBe(200);
    for (const kind of SITEMAP_PART_KINDS) {
      for (const l of LIVE_LANGS) {
        expect(robots).toContain(`Sitemap: https://viafrei.de${partedSitemap(kind, l)}\n`);
        expect(locs(index.text)).toContain(`https://viafrei.de${partSitemap(kind, l, 1)}`);
      }
    }
  });

  it("a list that has become shorter: the part past its new end is a 404 in every language", async () => {
    expect((await sitemapPart("charging", "de", 3, API_BASE, 2)).status).toBe(200);
    sitemapOutdated();
    forgetPartsCacheForTest();
    respond = catalogueReply({ ...ROWS, charging: ROWS.charging.slice(0, 2) });
    expect((await sitemapPart("charging", "de", 3, API_BASE, 2)).status).toBe(404);
    expect((await sitemapPart("charging", "fr", 3, API_BASE, 2)).status).toBe(404);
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
    expect(await text(stopsRoute(ctx("en-999999")) as Promise<Response>)).toMatchObject({ status: 503, retry: "300" });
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

// the stop page's indexability is shown on the rendered page: test/station-stop-render.test.ts
