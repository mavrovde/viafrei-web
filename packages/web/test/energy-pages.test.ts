/**
 * #1076: the fuel station and charging site pages in the shell — the address rule, the resolver (page / 301 / 404 /
 * 503), the head read off the fragment, the person-gated prices (a crawler never asks a refresh), the charging sitemaps
 * (the part bound, under 1 MB, 503 never an empty urlset; no fuel sitemap, #1167 S1) and the robots rule (the fuel
 * pages off the corpus crawlers, the charging pages not). Every digest answer is a stub: no network, no live provider.
 */
import { describe, expect, it } from "vitest";
import { canonicalPageSlugs, fuelPageKeyedSlug, chargingPageKeyedSlug, energyPagePath, pageKeyOf, ROUTE_WORDS as INGEST_WORDS } from "@viafrei/ingest";
import { ENERGY_KEY_LEN, ENERGY_PARTS_MAX, ENERGY_SITEMAP_PART, energyIndexSitemap, energyPartSitemap, energyPath, isEnergySlug } from "../src/site/energy.js";
import { ENERGY_PAGE_SHAPE, energyHeadOf, fetchEnergyList, resolveEnergyPage } from "../src/lib/energy-page.js";
import { FUEL_STATION_PATH, FUEL_STATION_ROOT, fuelStationRoute, fuelStationScript, stationPersonAsks } from "../src/lib/fuel-station.js";
import { energyIndexRoute, energyPartRoute } from "../src/lib/energy-sitemaps.js";
import { clearHeldSitemaps } from "../src/lib/sitemap-held.js";
import { DEGRADED_HEADER } from "../src/lib/degraded.js";
import { ALL_SITEMAPS, energyPartFiles, energyPartXml, indexFiles } from "../src/site/sitemaps.js";
import { CORPUS_CRAWLERS, CORPUS_DISALLOW, FRAGMENT_DISALLOW, robotsTxt } from "../src/site/discovery.js";
import { energyJsonLd } from "../src/site/structured-data.js";
import { LIVE_LANGS } from "../src/site/pages.js";

/** A sitemap's entries as [loc, lastmod] pairs (lastmod "" in an index). */
const locs = (xml: string): string[][] => [...xml.matchAll(/<loc>([^<]*)<\/loc>(?:<lastmod>([^<]*)<\/lastmod>)?/g)].map((m) => [m[1] ?? "", m[2] ?? ""]);
import type { FetchLike } from "../src/lib/tiles.js";
import type { PostLike } from "../src/lib/fuel-refresh.js";

const SLUG = "beispiel-beispielstadt-beispielweg-abcdefghij";
const BASE = "http://digest.test";

type Answer = { status?: number; type?: string; body?: string; headers?: Record<string, string> };
function digest(route: (url: string) => Answer): FetchLike & { asked: string[] } {
  const asked: string[] = [];
  const f = Object.assign((url: string) => {
    asked.push(url);
    const a = route(url);
    return Promise.resolve(new Response(a.body ?? "", { status: a.status ?? 200, headers: { "content-type": a.type ?? "text/html; charset=utf-8", ...(a.headers ?? {}) } }));
  }, { asked });
  return f;
}

const PAGE = `<section class="energypage energypage--fuel" id="energypage" data-kind="fuel" data-slug="${SLUG}" data-title="Beispiel in Beispielstadt – ViaFrei" data-description="Beispiel, Beispielweg 125, 50000 Beispielstadt" data-name="Beispiel" data-robots="index, follow, noarchive" data-lastmod="2026-11-02" data-street="Beispielweg 125" data-postcode="50000" data-city="Beispielstadt"><p>x</p><div class="energypage__prices" data-station="${SLUG}"></div></section>`;

describe("#1076 the address rule", () => {
  it("#1200: a slug is the slug shape with no internal id — the bare description, a short key or a pre-#1200 ten-letter key; the path is the English route word in every language", () => {
    expect(isEnergySlug(SLUG)).toBe(true);
    expect(isEnergySlug("abcdefghij")).toBe(true);
    for (const good of ["ladenetz-alsdorf-hubertusstrasse-17", "aral-nuernberg", "ladenetz-alsdorf-hubertusstrasse-17-abcd"]) expect(isEnergySlug(good), good).toBe(true);
    for (const bad of ["aral-ABCDEFGHIJ", "aral-abcdefghij-", "a".repeat(71) + "-abcdefghij", "aral-52062-aachen", "", "aral--x"]) expect(isEnergySlug(bad), bad).toBe(false);
    expect(energyPath("fuel", "en", SLUG)).toBe(`/en/fuel/${SLUG}`);
    expect(energyPath("charging", "de", SLUG)).toBe(`/de/charging/${SLUG}`);
  });
  it("is the ingest's rule: the same paths, and every slug the ingest builds is one the shell accepts", () => {
    expect(INGEST_WORDS.fuel).toBe("fuel");
    expect(INGEST_WORDS.charging).toBe("charging");
    for (const l of LIVE_LANGS) expect(energyPath("fuel", l, SLUG)).toBe(energyPagePath("fuel", l, SLUG));
    const long = "Sehr Lange Straße Mit Vielen Wörtern Und Noch Mehr Wörtern Bis Zum Ende";
    const slugs = [
      fuelPageKeyedSlug({ id: "00000000-0000-4000-8000-000000000125", brand: "Beispiel", name: "Beispiel-Tankstelle 125", city: "Beispielstadt", street: "Beispielweg" }),
      fuelPageKeyedSlug({ id: "x", brand: null, name: null, city: null, street: null }),
      chargingPageKeyedSlug({ sourceFeed: "afir_x", siteId: "S1", operator: "EnBW", name: long, city: "Garmisch-Partenkirchen", street: long }),
    ];
    for (const s of slugs) {
      expect(isEnergySlug(s), s).toBe(true);
      expect(s.slice(-ENERGY_KEY_LEN)).toMatch(/^[a-z]{10}$/);
    }
    expect(slugs[1]!.endsWith(pageKeyOf("fuel:x"))).toBe(true);
  });
  it("#1200: every canonical slug the ingest assigns — bare or with a short key — is one the shell accepts", () => {
    const rows = [
      { identity: "charging:afir_eclearing_stat:A", description: "ladenetz-alsdorf-hubertusstrasse-17" },
      { identity: "charging:afir_eclearing_stat:B", description: "ladenetz-alsdorf-hubertusstrasse-17" },
      { identity: "fuel:x", description: "beispiel-beispielstadt-beispielweg" },
      { identity: "fuel:y", description: "" },
    ];
    const slugs = [...canonicalPageSlugs(rows).values()];
    expect(slugs).toHaveLength(4);
    expect(slugs).toContain("beispiel-beispielstadt-beispielweg");
    for (const s of slugs) expect(isEnergySlug(s), s).toBe(true);
  });
});

describe("#1076 the page: resolved before anything renders", () => {
  const o = (f: FetchLike) => ({ baseUrl: BASE, timeoutMs: 500, fetchImpl: f });
  it("the digest's page is the page, with its head read and stripped", async () => {
    const f = digest(() => ({ body: PAGE }));
    const a = await resolveEnergyPage("fuel", "en", SLUG, o(f));
    // #1188: beside the page, its around block (`around-block-1188.test.ts`)
    expect(f.asked.filter((u) => !u.includes("/area?"))).toEqual([`${BASE}/internal/fuel/${SLUG}?lang=en`]);
    expect(a.kind).toBe("page");
    if (a.kind !== "page") return;
    expect(a.path).toBe(`/en/fuel/${SLUG}`);
    expect(a.head).toMatchObject({ title: "Beispiel in Beispielstadt – ViaFrei", name: "Beispiel", lastmod: "2026-11-02", street: "Beispielweg 125", postcode: "50000", city: "Beispielstadt" });
    expect(a.head.html).toMatch(ENERGY_PAGE_SHAPE);
    expect(a.head.html).not.toMatch(/data-(?:title|description|name|robots|lastmod|street|postcode|city|kind|slug)=/);
    expect(a.head.html).toContain(`data-station="${SLUG}"`);
  });
  it("a moved key is a 301 to the current slug; 404 is missing; anything else is unavailable, never a redirect", async () => {
    const cur = "aral-nuernberg-neue-str-abcdefghij";
    const moved = await resolveEnergyPage("fuel", "de", SLUG, o(digest(() => ({ body: `<section class="energypage energypage--fuel" id="energypage" data-moved="${cur}"></section>` }))));
    expect(moved).toEqual({ kind: "redirect", to: `/de/fuel/${cur}` });
    // a move to itself, or to something that is no slug, is no answer
    expect((await resolveEnergyPage("fuel", "de", SLUG, o(digest(() => ({ body: `<section class="energypage energypage--fuel" id="energypage" data-moved="${SLUG}"></section>` }))))).kind).toBe("unavailable");
    expect((await resolveEnergyPage("fuel", "de", SLUG, o(digest(() => ({ status: 404 }))))).kind).toBe("missing");
    for (const a of [{ status: 500 }, { type: "text/plain", body: PAGE }, { body: PAGE.replace("<p>x</p>", "<script>x</script>") }, { body: PAGE.replace("energypage--fuel", "energypage--charging") }, { body: "<p>hi</p>" }])
      expect((await resolveEnergyPage("fuel", "de", SLUG, o(digest(() => a)))).kind, JSON.stringify(a).slice(0, 60)).toBe("unavailable");
    const slow: FetchLike = (_u, init) => new Promise((_r, reject) => init?.signal?.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }))));
    expect((await resolveEnergyPage("fuel", "de", SLUG, { baseUrl: BASE, timeoutMs: 50, fetchImpl: slow })).kind).toBe("unavailable");
  });
  it("a slug that cannot be one asks nothing and is the 404 page", async () => {
    const f = digest(() => ({ body: PAGE }));
    for (const bad of ["../x-abcdefghij", "Aral-abcdefghij", "aral-52062-aachen"]) expect((await resolveEnergyPage("charging", "de", bad, o(f))).kind).toBe("missing");
    expect(f.asked).toEqual([]);
  });
  it("#1200: a bare canonical slug is asked of the digest and is the page; the old keyed address is a 301 to it", async () => {
    const bare = "ladenetz-alsdorf-hubertusstrasse-17";
    const old = `${bare}-gzgieqgteo`;
    const page = PAGE.replace("energypage--fuel", "energypage--charging").replace('data-kind="fuel"', 'data-kind="charging"').replaceAll(SLUG, bare);
    const f = digest((u) => (u.includes(`/${old}?`) ? { body: `<section class="energypage energypage--charging" id="energypage" data-moved="${bare}"></section>` } : { body: page }));
    const a = await resolveEnergyPage("charging", "de", bare, o(f));
    expect(a.kind).toBe("page");
    expect(a.kind === "page" && a.path).toBe(`/de/charging/${bare}`);
    expect(await resolveEnergyPage("charging", "de", old, o(f))).toEqual({ kind: "redirect", to: `/de/charging/${bare}` });
    // a rename: the previous canonical slug (bare, no key) is a 301 to the current one
    const renamed = digest(() => ({ body: `<section class="energypage energypage--charging" id="energypage" data-moved="${bare}-abcd"></section>` }));
    expect(await resolveEnergyPage("charging", "de", bare, o(renamed))).toEqual({ kind: "redirect", to: `/de/charging/${bare}-abcd` });
    expect(f.asked.filter((u) => !u.includes("/area?")).map((u) => u.replace(BASE, ""))).toEqual([`/internal/charging/${bare}?lang=de`, `/internal/charging/${old}?lang=de`]);
  });
  it("a fragment about another station gives no head (the layout's own words)", () => {
    const h = energyHeadOf(PAGE, "fuel", "other-abcdefghij");
    expect(h.title).toBeNull();
    expect(h.name).toBeNull();
    expect(h.html).not.toContain("data-title=");
  });
  // #1167 S2: a fuel station's page carries no JSON-LD at all (the rendered page: test/energy-page-render-1167.test.ts);
  // the graph is a charging site's alone
  it("a charging site's graph is a Place with its name and address — no live figure, no point", () => {
    const ev = (JSON.parse(energyJsonLd("charging", "en", "EnBW", "t", "d", `/en/charging/${SLUG}`, { street: "Hauptstraße 3", postcode: null, city: "Fulda" })) as { "@graph": Record<string, unknown>[] })["@graph"];
    expect(ev.find((n) => n["@type"] === "Place" && n["name"] === "EnBW")).toMatchObject({ address: { streetAddress: "Hauptstraße 3", addressLocality: "Fulda", addressCountry: "DE" } });
    expect(ev.some((n) => n["@type"] === "GasStation")).toBe(false);
    expect(JSON.stringify(ev.slice(2))).not.toMatch(/price|offer|"geo"|latitude|longitude|€|EUR/i);
  });
});

const PERSON = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) Firefox/131.0", "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" };
const req = (h: Record<string, string>, q = `station=${SLUG}&lang=de`, method = "GET") => new Request(`https://viafrei.de${FUEL_STATION_PATH}?${q}`, { method, headers: h });
const PRICES = `<div class="${FUEL_STATION_ROOT}"><p>Super E5 1,69<sup>9</sup></p></div>`;
const SENTENCE = `<div class="${FUEL_STATION_ROOT}"><p class="pcard__note">nur beim Ansehen</p></div>`;

function refresh(): PostLike & { asked: string[] } {
  const asked: string[] = [];
  const f = ((_u: string, init: { body: string }) => {
    asked.push(init.body);
    return Promise.resolve({ status: 200, json: () => Promise.resolve({ state: "pending", queue: { position: 1, etaMs: 2000 } }) });
  }) as unknown as PostLike & { asked: string[] };
  f.asked = asked;
  return f;
}

describe("#1076 the prices of one station: a person's view only (PF2/PF3), and a crawler never asks a refresh", () => {
  const stale = (url: string): Answer => (url.includes("refused=1") ? { body: SENTENCE } : { body: PRICES, headers: url.includes("fuel=") ? {} : { "fuel-ask": "pt:49.4500,11.0600" } });
  it("a person's view with nothing current asks the site door about the station's point, then shows the answer to be re-read", async () => {
    const d = digest(stale);
    const r = refresh();
    const res = await fuelStationRoute(req(PERSON), { baseUrl: BASE, timeoutMs: 500, fetchImpl: d, refreshUrl: "http://mcp.test", refreshFetch: r });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("x-robots-tag")).toContain("noindex");
    expect(r.asked).toEqual([JSON.stringify({ at: "pt:49.4500,11.0600" })]);
    expect(d.asked).toEqual([`${BASE}/internal/fuel/${SLUG}/prices?lang=de`, `${BASE}/internal/fuel/${SLUG}/prices?lang=de&fuel=pending&fuelPos=1&fuelEta=2`]);
    expect(await res.text()).toMatch(/^<div class="fuel-station" data-vf-refill="\d+"/);
  });
  it("prices inside the window: shown, nothing asked", async () => {
    const r = refresh();
    const res = await fuelStationRoute(req(PERSON), { baseUrl: BASE, timeoutMs: 500, fetchImpl: digest(() => ({ body: PRICES })), refreshUrl: "http://mcp.test", refreshFetch: r });
    expect(await res.text()).toBe(PRICES);
    expect(r.asked).toEqual([]);
  });
  const crawlers: [string, Record<string, string>][] = [
    ["a crawler class from nginx (search)", { ...PERSON, "x-vf-agent-class": "search" }],
    ["a crawler class from nginx (seo)", { ...PERSON, "x-vf-agent-class": "seo" }],
    ["any class at all", { ...PERSON, "x-vf-agent-class": "unknown-bot" }],
    ["a crawler user agent", { ...PERSON, "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" }],
    ["a navigation to the fragment", { ...PERSON, "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" }],
    ["a cross-site fetch", { ...PERSON, "sec-fetch-site": "cross-site" }],
    ["a prefetch", { ...PERSON, "sec-purpose": "prefetch" }],
  ];
  for (const [what, h] of crawlers)
    it(`${what}: the sentence alone, the digest asked with refused=1 only, and no refresh`, async () => {
      expect(stationPersonAsks(req(h))).toBe(false);
      const d = digest(stale);
      const r = refresh();
      const res = await fuelStationRoute(req(h), { baseUrl: BASE, timeoutMs: 500, fetchImpl: d, refreshUrl: "http://mcp.test", refreshFetch: r });
      expect(await res.text()).toBe(SENTENCE);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(d.asked).toEqual([`${BASE}/internal/fuel/${SLUG}/prices?lang=de&refused=1`]);
      expect(r.asked).toEqual([]);
    });
  it("a HEAD asks nothing either; a malformed query is a 404 that asks nothing; a foreign answer is a 502", async () => {
    const r = refresh();
    const d = digest(stale);
    await fuelStationRoute(req(PERSON, undefined, "HEAD"), { baseUrl: BASE, timeoutMs: 500, fetchImpl: d, refreshUrl: "http://mcp.test", refreshFetch: r });
    expect(r.asked).toEqual([]);
    const d2 = digest(stale);
    for (const q of ["station=Aral&lang=de", "station=aral-52062&lang=de", `station=${SLUG}&lang=xx`, `lang=de`]) expect((await fuelStationRoute(req(PERSON, q), { baseUrl: BASE, timeoutMs: 500, fetchImpl: d2 })).status).toBe(404);
    expect(d2.asked).toEqual([]);
    expect((await fuelStationRoute(req(PERSON), { baseUrl: BASE, timeoutMs: 500, fetchImpl: digest(() => ({ body: "<div class=\"place-fuel\">x</div>" })) })).status).toBe(502);
  });
  it("the script asks the fragment path for the slot's own station, only when shown, and is the page's one fetch", () => {
    const js = fuelStationScript();
    expect(js).toContain(JSON.stringify(FUEL_STATION_PATH));
    expect(js).toContain('getAttribute("data-station")');
    expect(js).toContain("IntersectionObserver");
    expect(js).toContain("document.prerendering!==true");
    expect(js.match(/fetch\(/g)).toHaveLength(1);
  });
  it("the fragment path is under the robots line every group carries", () => {
    expect(FUEL_STATION_PATH.startsWith(FRAGMENT_DISALLOW)).toBe(true);
  });
});

describe("#1076 the sitemaps: per kind, per language, per part — each far under 1 MB, never an empty answer", () => {
  const longest = (i: number): string => `${"x".repeat(80 - ENERGY_KEY_LEN - 1 - 6)}${String(i).padStart(6, "0")}-abcdefghij`;
  it("a full part of the longest slugs in the longest language prefix is under 1 MB", () => {
    const entries = Array.from({ length: ENERGY_SITEMAP_PART }, (_, i) => ({ slug: longest(i), day: "2026-11-02" }));
    const xml = energyPartXml("charging", "de", entries);
    expect(Buffer.byteLength(xml, "utf8")).toBeLessThan(1_000_000);
    expect(xml.match(/<url>/g)).toHaveLength(ENERGY_SITEMAP_PART);
    expect(xml).not.toContain("hreflang");
  });
  const list = (total: number, n: number, extra: Record<string, string> = {}) => (): Answer => ({
    type: "text/plain; charset=utf-8",
    headers: { "energy-pages": String(total), "energy-parts": String(Math.ceil(total / ENERGY_SITEMAP_PART)), ...extra },
    body: Array.from({ length: n }, (_, i) => `st-${String(i)}-abcdefghij\t2026-11-0${String((i % 9) + 1)}\n`).join(""),
  });
  it("a part is read with its bound; a longer one, a bad line or headers that do not add up are no answer", async () => {
    const o = (f: FetchLike) => ({ baseUrl: BASE, timeoutMs: 500, fetchImpl: f });
    const ok = await fetchEnergyList("charging", 1, o(digest(list(7000, ENERGY_SITEMAP_PART))));
    expect(ok?.parts).toBe(2);
    expect(ok?.entries).toHaveLength(ENERGY_SITEMAP_PART);
    expect(await fetchEnergyList("charging", 1, o(digest(list(7000, ENERGY_SITEMAP_PART + 1))))).toBeNull();
    expect(await fetchEnergyList("charging", 1, o(digest(list(7000, 3, { "energy-parts": "3" }))))).toBeNull();
    expect(await fetchEnergyList("charging", 1, o(digest(() => ({ type: "text/plain", headers: { "energy-pages": "1", "energy-parts": "1" }, body: "Not A Slug\t2026-11-02\n" }))))).toBeNull();
    expect(await fetchEnergyList("charging", 1, o(digest(list(7000, 0))))).toBeNull();
    expect(await fetchEnergyList("charging", 0, o(digest(list(7000, 5))))).toBeNull();
    // more parts than the index may name (50 x 5 000): no answer, though the headers add up
    expect(await fetchEnergyList("charging", 1, o(digest(list(ENERGY_PARTS_MAX * ENERGY_SITEMAP_PART, 5))))).not.toBeNull();
    expect(await fetchEnergyList("charging", 1, o(digest(list(ENERGY_PARTS_MAX * ENERGY_SITEMAP_PART + 1, 5))))).toBeNull();
  });
  it("a part route: the urlset; past the count a 404; the digest not answering a 503, never an empty urlset", async () => {
    const res = await energyPartRoute("charging", "en", "1", { baseUrl: BASE, fetchImpl: digest(list(12, 12)) });
    expect(res.status).toBe(200);
    const xml = await res.text();
    expect(xml.match(/<url>/g)).toHaveLength(12);
    expect(locs(xml)).toContainEqual(["https://viafrei.de/en/charging/st-0-abcdefghij", "2026-11-01"]);
    expect((await energyPartRoute("charging", "en", "2", { baseUrl: BASE, fetchImpl: digest(() => ({ type: "text/plain", headers: { "energy-pages": "12", "energy-parts": "1" }, body: "" })) })).status).toBe(404);
    // #1205: the digest not answering serves the list this process last built for that address (a 200, degraded) …
    const held = await energyPartRoute("charging", "en", "1", { baseUrl: BASE, fetchImpl: digest(() => ({ status: 500 })) });
    expect(held.status).toBe(200);
    expect(held.headers.get(DEGRADED_HEADER)).toBe("1");
    expect(await held.text()).toBe(xml);
    // … and with nothing held, the 503 — never an empty urlset
    clearHeldSitemaps();
    expect((await energyPartRoute("charging", "en", "1", { baseUrl: BASE, fetchImpl: digest(() => ({ status: 500 })) })).status).toBe(503);
    for (const [l, p] of [["xx", "1"], ["en", "0"], ["en", "01"], ["en", "51"], ["en", "x"]] as const) expect((await energyPartRoute("charging", l, p, { baseUrl: BASE, fetchImpl: digest(list(1, 1)) })).status, `${l} ${p}`).toBe(404);
  });
  it("the charging index names every part in every language; the site index names them too; robots.txt names the index", async () => {
    const res = await energyIndexRoute("charging", { baseUrl: BASE, fetchImpl: digest(list(12_001, ENERGY_SITEMAP_PART)) });
    const xml = await res.text();
    expect(xml.match(/<sitemap>/g)).toHaveLength(3 * LIVE_LANGS.length);
    expect(locs(xml).map(([loc]) => loc)).toContain(`https://viafrei.de${energyPartSitemap("charging", "de", 3)}`);
    expect(xml).not.toContain(energyPartSitemap("charging", "de", 4));
    expect((await energyIndexRoute("charging", { baseUrl: BASE, fetchImpl: digest(() => ({ status: 503 })) })).status, "held from the build above").toBe(200);
    clearHeldSitemaps();
    expect((await energyIndexRoute("charging", { baseUrl: BASE, fetchImpl: digest(() => ({ status: 503 })) })).status).toBe(503);
    expect(energyPartFiles("charging", 2)).toHaveLength(2 * LIVE_LANGS.length);
    expect(energyPartFiles("charging", 1000)).toHaveLength(50 * LIVE_LANGS.length);
    const paths = indexFiles(null, null, null, null, { charging: 2 }).map((f) => f.path);
    for (const l of LIVE_LANGS) {
      expect(paths).toContain(energyPartSitemap("charging", l, 2));
      expect(paths).not.toContain(energyPartSitemap("charging", l, 3));
    }
    expect(indexFiles().map((f) => f.path).some((p) => /fuel|charging/.test(p))).toBe(false);
    expect(ALL_SITEMAPS).toContain(energyIndexSitemap("charging"));
    expect(robotsTxt()).toContain(`Sitemap: https://viafrei.de${energyIndexSitemap("charging")}\n`);
  });
  it("#1167 S1: no fuel sitemap — the site index names no fuel part however the digest counts, robots.txt names none", () => {
    // a stray `fuel` count (the pre-#1167 shape of the call) is not a fuel part either
    const paths = indexFiles(null, null, null, null, { charging: 2, ...({ fuel: 3 } as object) }).map((f) => f.path);
    expect(paths.filter((p) => p.includes("fuel"))).toEqual([]);
    expect(ALL_SITEMAPS.filter((p) => p.includes("fuel"))).toEqual([]);
    expect(robotsTxt()).not.toMatch(/^Sitemap: .*fuel/mu);
  });
});

describe("#1076 robots: a fuel station's page is off the corpus crawlers, a charging site's is not", () => {
  it("the fuel rule's prefix covers every fuel station page and no charging page, in every language", () => {
    const txt = robotsTxt();
    for (const l of LIVE_LANGS) {
      expect(CORPUS_DISALLOW.some((d) => energyPath("fuel", l, SLUG).startsWith(d)), l).toBe(true);
      expect(CORPUS_DISALLOW.some((d) => energyPath("charging", l, SLUG).startsWith(d)), l).toBe(false);
    }
    for (const c of CORPUS_CRAWLERS) {
      const group = txt.split(`User-agent: ${c}\n`)[1]!.split("\n\n")[0]!.split("\n");
      for (const l of LIVE_LANGS) expect(group).toContain(`Disallow: /${l}/fuel`);
      expect(group.some((x) => x.includes("/charging"))).toBe(false);
    }
  });
});
