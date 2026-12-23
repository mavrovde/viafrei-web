/**
 * The bundled card read (`listPlaceCards`, `GET /v1/place-cards`): the place and charging pages read their cards in
 * one request in place of one read per card, and render each card from its `answer` exactly as from its single read.
 * Checked on the API mock, whose bundle is built from the single operations' own answers (`PLACE_CARD_QUERIES`), so
 * a page that renders differently in the two modes is the site's difference, never the fixtures'. One fixture is made
 * to answer at the asked point (`parkingAt`): the recorded parking answer is one list whatever is asked, and the single
 * lorry read derives its rows from its grid cell's answer by their distance to the page's point (`lorryRowsAt`), where
 * the bundle asks at the point, as the single read does when the cell's answer is not exact; an API that answers at
 * the asked point gives both the same rows, the fixed list does not.
 *  - parity: the rendered page, bundled and single, the same HTML (place and charging pages, de and en);
 *  - the read count of a cold page: one card read in place of eleven and more (the charging page's sites nearby are
 *    the bundle's charging card, so that page asks three reads in all);
 *  - a failed card (a non-200 status inside the 200) is that card's error alone, as a failed single read is; its last
 *    good answer answers it while it may; the bundle with it is kept for its own (short) max-age;
 *  - the bundle not read at all: every card's error, the page stands;
 *  - the rollback setting `WEB_PLACE_CARDS_BUNDLE` (default on, 0 or 1);
 *  - the cache: the bundle is fresh no longer than its max-age and kept by its card lane; its cards trimmed as their
 *    own operations' answers are.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { first, text } from "@viafrei/design/testing";
import { cacheControlOf, createApiCache, SITE_CACHE_RULES, type ApiLane, type ApiLimiter } from "../src/api/cache.js";
import { apiLangOf, apiTextLangOf, type ApiFetch } from "../src/api/client.js";
import { PLACE_CARD_PATHS, PLACE_CARDS_PATH } from "../src/api/place-cards.js";
import { trimSiteAnswer, ROAD_FORECAST_READ } from "../src/api/trim.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { geodesicMetres, PLACE_CARDS_BUNDLE, PLACE_CARDS_BUNDLE_PERMITS, readPlaceCardsBundle } from "../src/blocks/place-cards.js";
import { resolveChargingPageFromApi } from "../src/lib/energy-page.js";
import { resolveMotorwayPage } from "../src/lib/motorway-page.js";
import { resolvePlacePageFromApi } from "./place-page-api.js";
import { cachedPlaceIndex, clearHeldPlaceIndex } from "../src/lib/place-catalogue.js";
import { catalogueOf } from "./place-api-fake.js";
import { readSettings, SETTING_SPECS } from "../src/lib/settings.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { API_BASE, createApiMock, OPS, PLACE_CARD_QUERIES, problem, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";

type Env = { data: Record<string, unknown>; meta: Record<string, unknown> & { generatedAt: string } };
const snap = (id: string): Env => {
  const s = snapshotOf<Env>(id);
  if (s === undefined) throw new Error(`no recorded ${id}`);
  return s;
};
const ok = (body: unknown): MockReply => ({ status: 200, body });
const SLUG = "tanke-koeln-ludwigstr-6-qwertzuiop";
const NOW = new Date(snap("getChargingSite").meta.generatedAt);
const siteAt = (slug: string): Env => {
  const s = snap("getChargingSite");
  s.data["slug"] = slug;
  return s;
};
const locationAnswer = (): Env => {
  const s = snap("describeLocation");
  s.data["gemeinde"] = { ...(s.data["gemeinde"] as object), slug: "koeln" };
  return s;
};

/** The recorded parking rows as the API answers them at the asked point: within `radius_m` of `at`, nearest first, at most `limit`, each with its distance from `at`. */
const parkingAt = (u: URL): MockReply => {
  const s = snap("listParkingOptions");
  const [lat, lon] = (u.searchParams.get("at") ?? "").split(",").map(Number) as [number, number];
  const radius = Number(u.searchParams.get("radius_m") ?? "5000");
  const limit = Number(u.searchParams.get("limit") ?? "20");
  const rows = (s.data as unknown as Record<string, unknown>[])
    .map((r) => ({ ...r, distanceM: Math.round(geodesicMetres({ lat, lon }, r["location"] as { lat: number; lon: number })) }))
    .filter((r) => r.distanceM <= radius)
    .sort((a, b) => a.distanceM - b.distanceM || String(a["id"]).localeCompare(String(b["id"])))
    .slice(0, limit);
  return ok({ ...s, data: rows });
};

/** The recorded speed cameras as the API answers them at the asked point: each block's rows within `radius_m` of `at`, nearest first, at most `limit`. */
const speedAt = (u: URL): MockReply => {
  const s = snap("listSpeedCameras");
  const [lat, lon] = (u.searchParams.get("at") ?? "").split(",").map(Number) as [number, number];
  const radius = Number(u.searchParams.get("radius_m") ?? "5000");
  const limit = Number(u.searchParams.get("limit") ?? "20");
  const dist = (r: Record<string, unknown>): number => geodesicMetres({ lat, lon }, r["location"] as { lat: number; lon: number });
  const near = (v: unknown): Record<string, unknown>[] =>
    (v as Record<string, unknown>[])
      .filter((r) => dist(r) <= radius)
      .sort((a, b) => dist(a) - dist(b) || String(a["id"]).localeCompare(String(b["id"])))
      .slice(0, limit);
  const official = near(s.data["official"]);
  return ok({ ...s, data: { ...s.data, official, officialTotal: official.length, osm: near(s.data["osm"]) } });
};

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const mockOf = (r: Readonly<Record<string, (url: URL) => MockReply>> = {}): ApiMock => {
  const m = createApiMock({ fields: ["StopBoard.slug"], respond: { getChargingSite: (u) => ok(siteAt(decodeURIComponent(u.pathname.split("/").pop() ?? ""))), describeLocation: () => ok(locationAnswer()), listParkingOptions: parkingAt, ...r } });
  mocks.push(m);
  return m;
};
const counts = (m: ApiMock): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const c of m.calls) out[c.operationId] = (out[c.operationId] ?? 0) + 1;
  return out;
};
const placePage = async (lang: Lang, cardsBundle: boolean, r: Readonly<Record<string, (url: URL) => MockReply>> = {}, m = mockOf(r), cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES })) => {
  const a = await resolvePlacePageFromApi(lang, "koeln", { cache, now: () => NOW, cardsBundle });
  if (a?.kind !== "page") throw new Error(`no place page: ${String(a?.kind)}`);
  return { m, html: a.place.html };
};
const chargingPage = async (lang: Lang, cardsBundle: boolean, r: Readonly<Record<string, (url: URL) => MockReply>> = {}) => {
  const m = mockOf(r);
  const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES });
  const a = await resolveChargingPageFromApi(lang, SLUG, { cache, now: () => NOW, cardsBundle });
  if (a.kind !== "page" || a.area.kind !== "ok") throw new Error(`no charging page with cards: ${a.kind}`);
  return { m, page: a, html: a.area.html };
};

describe("the bundle's cards are the single reads' queries", () => {
  it("the mock's bundle asks each card's operation what the single read asks, and every card has its operation", () => {
    expect(Object.keys(PLACE_CARD_QUERIES).sort()).toEqual(Object.keys(PLACE_CARD_PATHS).sort());
    for (const [k, q] of Object.entries(PLACE_CARD_QUERIES)) expect(q("1,2", "p", "C")[0].replace("/p/", "/{placeId}/"), k).toBe(PLACE_CARD_PATHS[k as keyof typeof PLACE_CARD_PATHS]);
  });
});

describe("parity: a page renders the same bundled and read card by card", () => {
  it.each(["de", "en", "pl"] as const)("the place page (%s)", async (lang) => {
    const bundled = await placePage(lang, true);
    const single = await placePage(lang, false);
    // the API's languages per page: a message read (and the bundle that carries them) asks in the page's own language
    // (Release A, `apiTextLangOf`), every other read in the API's two (`apiLangOf`); the held station catalogue the
    // stations card links against is one read for every language, outside this
    const asked = (m: ApiMock): string[] => [...new Set(m.calls.filter((c) => c.operationId !== "listCatalogue").map((c) => c.url.searchParams.get("lang") ?? "none"))].sort();
    const langs = [...new Set([apiLangOf(lang), apiTextLangOf(lang)])].sort();
    expect(asked(bundled.m)).toEqual(langs);
    expect(asked(single.m).filter((l) => l !== "none")).toEqual(langs);
    expect(bundled.html).toBe(single.html);
    expect(bundled.html).toContain('id="pcard-speed"');
  });

  it.each(["de", "en", "pl"] as const)("the charging page (%s): its whole answer, the around block's cards with it", async (lang) => {
    const bundled = await chargingPage(lang, true);
    const single = await chargingPage(lang, false);
    expect(JSON.stringify(bundled.page)).toBe(JSON.stringify(single.page));
    expect(bundled.html).toContain('id="pcard-roads"');
  });

  it.each(["de", "en"] as const)("the exit page (%s): its page, its area and its ODbL notices", async (lang) => {
    const motorways = (): unknown => {
      const l = snap("listMotorways") as unknown as { data: Record<string, unknown>[] };
      return { ...l, data: [{ ...l.data[0], road: "A3", name: "A3", exits: [{ id: "lcl:115", number: "115", name: "AS Passau-Nord", kind: "junction", state: "09", lat: 48.6, lon: 13.4 }] }] };
    };
    const conditions = (): unknown => snap("getMotorwayConditions");
    const exitPage = async (cardsBundle: boolean) => {
      const m = mockOf({ listMotorways: () => ok(motorways()), getMotorwayConditions: () => ok(conditions()), listSpeedCameras: speedAt });
      const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES });
      const a = await resolveMotorwayPage(lang, "a3", "exit-115-passau-nord", new URLSearchParams(), { cache, catalogue: cache, cardsBundle });
      if (a.kind !== "page" || a.area?.kind !== "ok") throw new Error(`no exit page with cards: ${a.kind}`);
      return { m, html: a.html, area: a.area.html };
    };
    const bundled = await exitPage(true);
    const single = await exitPage(false);
    expect(counts(bundled.m)["listPlaceCards"]).toBe(1);
    expect(counts(single.m)["listPlaceCards"]).toBeUndefined();
    expect(bundled.html).toBe(single.html);
    expect(bundled.area).toBe(single.area);
    const odbl = (h: string): number => h.match(/ODbL/gu)?.length ?? 0;
    expect(odbl(bundled.html + bundled.area)).toBe(odbl(single.html + single.area));
    expect(odbl(bundled.area)).toBeGreaterThan(0);
    // the speed read is asked at the exit and answers no site within its ring there: no speed card on either path, as
    // prod 0.11.7's digest wrote none for an empty answer (the place page's own case above keeps its card with rows)
    expect(counts(single.m)["listSpeedCameras"]).toBe(1);
    expect(bundled.area).not.toContain('id="pcard-speed"');
  });
});

/** The held station catalogue's reads on a cold page: the mock's unrecorded catalogue, its first page and the second its cursor asks. */
const CATALOGUE_READS = 2;

describe("the read count of a cold page", () => {
  it("the place page: its overview and ONE card read, where the single reads are eleven and more", async () => {
    const bundled = await placePage("de", true);
    // and the held station catalogue the stations card links its stops' pages against (its pages, held after); no
    // whereabouts read: the Gemeinde key it gave the digest's refresh is no longer asked (the fuel slot asks its point).
    // No place index read either: the page's cards never read the whole index, they take the key from the one the
    // process holds (none given here: no region lead, no punctuality read)
    expect(counts(bundled.m)).toEqual({ getPlaceOverview: 1, listPlaceCards: 1, listCatalogue: CATALOGUE_READS });
    const single = await placePage("de", false);
    const cardReads = single.m.calls.filter((c) => c.operationId !== "getPlaceOverview" && c.operationId !== "describeLocation" && c.operationId !== "listCatalogue");
    expect(cardReads.length).toBeGreaterThanOrEqual(11);
    expect(cardReads.map((c) => c.operationId)).not.toContain("listPlaceCards");
  });

  it("the place page with a held index naming its slug: the region lead's two punctuality reads, the index never read by the page; a warm second view asks neither again", async () => {
    // the process's held place index, read once before the page (`warmPlaceIndex`), from its own cache
    clearHeldPlaceIndex();
    const im = mockOf({ listCatalogue: catalogueOf([["koeln", "Köln", "05315000"]]) });
    const index = createApiCache({ baseUrl: API_BASE, fetchImpl: im.fetch, env: {}, rules: SITE_CACHE_RULES });
    expect((await cachedPlaceIndex(index))?.map((e) => e.ags)).toEqual(["05315000"]);
    expect(counts(im)).toEqual({ listCatalogue: 1 });
    const m = mockOf();
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES });
    const view = () => resolvePlacePageFromApi("de", "koeln", { cache, index, now: () => NOW, cardsBundle: true });
    await view();
    // the Kreis (Köln's 05315) and the Land (05): limit 1 each; the station catalogue as on every place page
    expect(counts(m)).toEqual({ getPlaceOverview: 1, listPlaceCards: 1, listCatalogue: CATALOGUE_READS, listTransitDisruptions: 2, listSpeedCameras: 1 });
    // the rows by street of its municipality's speed-check list: the API gives them by the municipality's key only
    expect(m.calls.filter((c) => c.operationId === "listSpeedCameras").map((c) => `${c.url.searchParams.get("ags") ?? ""}:${c.url.searchParams.get("radius_m") ?? ""}:${c.url.searchParams.get("limit") ?? ""}`)).toEqual(["05315000:1000:200"]);
    expect(m.calls.filter((c) => c.operationId === "listTransitDisruptions").map((c) => `${c.url.searchParams.get("area") ?? ""}:${c.url.searchParams.get("limit") ?? ""}`).sort()).toEqual(["05315:1", "05:1"]);
    const before = counts(m);
    await view();
    const after = counts(m);
    expect(after["listTransitDisruptions"]).toBe(before["listTransitDisruptions"]);
    expect(after["listSpeedCameras"]).toBe(before["listSpeedCameras"]);
    expect(after["listCatalogue"]).toBe(before["listCatalogue"]);
    // the held index's background refresh is answered by its cache: the index's API saw its one read
    expect(counts(im)).toEqual({ listCatalogue: 1 });
    clearHeldPlaceIndex();
  });

  it("the place page while the index is not held yet: the cards without the region lead, never a wait for the index", async () => {
    clearHeldPlaceIndex();
    const im = mockOf({ listCatalogue: catalogueOf([["koeln", "Köln", "05315000"]]) });
    const index = createApiCache({ baseUrl: API_BASE, fetchImpl: im.fetch, env: {}, rules: SITE_CACHE_RULES });
    const m = mockOf();
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES });
    const a = await resolvePlacePageFromApi("de", "koeln", { cache, index, now: () => NOW, cardsBundle: true });
    expect(a?.kind).toBe("page");
    expect(counts(m)["listTransitDisruptions"]).toBeUndefined();
    expect(counts(m)["listSpeedCameras"]).toBeUndefined();
    // the page started the index's first read in the background, for the views after it
    await cachedPlaceIndex(index);
    expect(counts(im)).toEqual({ listCatalogue: 1 });
    clearHeldPlaceIndex();
  });

  it("the charging page: the site, its whereabouts and ONE card read, whose charging card is also its sites nearby, where the single reads are 14 in all", async () => {
    const bundled = await chargingPage("de", true);
    expect(counts(bundled.m)).toEqual({ getChargingSite: 1, describeLocation: 1, listPlaceCards: 1, listCatalogue: CATALOGUE_READS });
    expect(bundled.m.calls.map((c) => c.operationId).filter((x) => x !== "listCatalogue")).toEqual(["getChargingSite", "describeLocation", "listPlaceCards"]);
    expect(bundled.html).toBe((await chargingPage("de", false)).html);
    const single = await chargingPage("de", false);
    expect(single.m.calls.filter((c) => c.operationId !== "listCatalogue")).toHaveLength(14);
  });
});

describe("a failed card is that card's error alone", () => {
  const refused = { listSpeedCameras: () => problem(429, "rate-limited"), listStopBoards: () => problem(503, "overloaded") };

  it.each(["place", "charging"] as const)("the %s page: two cards refused inside the bundle's 200 render as two refused single reads do", async (page) => {
    const [bundled, single] = page === "place" ? await Promise.all([placePage("de", true, refused), placePage("de", false, refused)]) : await Promise.all([chargingPage("de", true, refused), chargingPage("de", false, refused)]);
    expect(bundled.html).toBe(single.html);
    expect(text(first(bundled.html, "#pcard-speed")!)).toContain(BLOCKS_COPY.de.place.error);
    expect(text(first(bundled.html, "#pcard-roads")!)).not.toContain(BLOCKS_COPY.de.place.error);
    expect(counts(bundled.m)["listPlaceCards"]).toBe(1);
  });

  it("the charging card refused: the charging page's sites nearby and its card fail together, the page the same in both modes", async () => {
    const r = { listChargingOptions: () => problem(503, "overloaded") };
    const [bundled, single] = await Promise.all([chargingPage("de", true, r), chargingPage("de", false, r)]);
    expect(JSON.stringify(bundled.page)).toBe(JSON.stringify(single.page));
    expect(text(first(bundled.html, "#pcard-charging")!)).toContain(BLOCKS_COPY.de.place.error);
  });

  it("a bundle with a failed card is kept for its short max-age: at most one bundle read per max-age, the card answered by its last good answer", async () => {
    let fail = false;
    let clock = NOW.getTime();
    const m = mockOf({ listSpeedCameras: () => (fail ? problem(503, "overloaded") : ok(snap("listSpeedCameras"))) });
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES, now: () => clock });
    const at = "50.93836,6.95513";
    const bundles = (): number => m.calls.filter((c) => c.operationId === "listPlaceCards").length;
    const a = await readPlaceCardsBundle(cache, "de", at, {});
    expect(a.speed?.stale).toBe(false);
    fail = true;
    clock += 61_000;
    const b = await readPlaceCardsBundle(cache, "de", at, {});
    expect(bundles()).toBe(2);
    expect([b.speed?.stale, b.speed?.heldMs]).toEqual([true, 61_000]);
    expect([b.roads?.stale, b.roads?.heldMs]).toEqual([false, 0]);
    // a card failed for a passing cause (503): the bundle says max-age=15 (`cache.cards_failed_max_age`), and every
    // page within it is answered from the kept bundle, no read
    const t0 = clock;
    for (const dt of [1_000, 7_500, 15_000]) {
      clock = t0 + dt;
      const c = await readPlaceCardsBundle(cache, "de", at, {});
      expect(bundles(), `+${String(dt)} ms`).toBe(2);
      expect(c.speed?.stale).toBe(true);
    }
    clock = t0 + 15_001;
    const d = await readPlaceCardsBundle(cache, "de", at, {});
    expect(bundles()).toBe(3);
    // the held card keeps the time of the answer it came from: the failing bundles stored since never refresh it
    expect([d.speed?.stale, d.speed?.heldMs]).toEqual([true, 76_001]);
  });

  it("past what the site may serve, the held card is no answer: it ages out from its own answer, however many failing bundles came since", async () => {
    let fail = false;
    let clock = NOW.getTime();
    const m = mockOf({ listSpeedCameras: () => (fail ? problem(503, "overloaded") : ok(snap("listSpeedCameras"))) });
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES, now: () => clock });
    const at = "50.93836,6.95513";
    await readPlaceCardsBundle(cache, "de", at, {});
    fail = true;
    const maxStale = SITE_CACHE_RULES[PLACE_CARDS_PATH]!.maxStaleMs;
    clock += maxStale - 10_000;
    expect((await readPlaceCardsBundle(cache, "de", at, {})).speed?.heldMs).toBe(maxStale - 10_000);
    clock += 10_001;
    const b = await readPlaceCardsBundle(cache, "de", at, {});
    expect(b.speed).toBeNull();
    expect(b.roads).not.toBeNull();
  });

  it("a no-store bundle with answered cards is kept for the default fresh time, its failed card answered by its last good answer", async () => {
    let fail = false;
    let clock = NOW.getTime();
    const noStore = (u: URL): MockReply => ({ status: 200, body: { data: Object.fromEntries(Object.keys(PLACE_CARD_QUERIES).filter((k) => k !== "neighbours" || u.searchParams.has("place")).map((k) => [k, k === "speed" && fail ? { status: 503, answer: problem(503, "overloaded").body } : { status: 200, answer: snap(k === "speed" ? "listSpeedCameras" : "listRoadConditions") }])), meta: { generatedAt: NOW.toISOString(), attribution: [] } }, headers: { "cache-control": fail ? "no-store" : "max-age=60" } });
    const m = mockOf({ listPlaceCards: noStore });
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES, now: () => clock });
    await readPlaceCardsBundle(cache, "de", "1,2", {});
    fail = true;
    clock += 61_000;
    const b = await readPlaceCardsBundle(cache, "de", "1,2", {});
    expect([b.speed?.stale, b.speed?.heldMs]).toEqual([true, 61_000]);
    // the no-store bundle has answered cards, so it is kept for the default fresh time: the next view reads nothing
    await readPlaceCardsBundle(cache, "de", "1,2", {});
    expect(m.calls.filter((c) => c.operationId === "listPlaceCards")).toHaveLength(2);
  });

  it("the bundle not read at all: every card's error, the page stands", async () => {
    const r = { listPlaceCards: () => problem(503, "overloaded") };
    const { html } = await placePage("de", true, r);
    expect(text(first(html, "#pcard-roads")!)).toContain(BLOCKS_COPY.de.place.error);
    expect(text(first(html, "#pcard-speed")!)).toContain(BLOCKS_COPY.de.place.error);
    // the charging page stands with its around block in its loading state (the page's script asks again; without script
    // its one sentence is the cards' error), as when every single read failed — 0.11.7's area that did not answer
    const m = mockOf(r);
    const a = await resolveChargingPageFromApi("de", SLUG, { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES }), now: () => NOW, cardsBundle: true });
    expect([a.kind, a.kind === "page" ? a.area.kind : null]).toEqual(["page", "loading"]);
  });
});

describe("a no-store bundle costs no more reads than its cards' single reads (WEB_PLACE_CARDS_BARE_FRESH_MS)", () => {
  // a no-store bundle has no max-age: it is kept for the rule's bare fresh time, the default rule's by default
  const FRESH = SITE_CACHE_RULES[PLACE_CARDS_PATH]!.bareFreshMs!;
  const AT = "50.93836,6.95513";
  // an empty disabled-bays answer credits no source, so the API's answer has no ETag and the bundle is no-store
  const emptyBays = (): MockReply => {
    const s = snap("listParkingBays");
    return { status: 200, body: { ...s, data: [] }, headers: { etag: "" } };
  };
  const bundles = (m: ApiMock): number => m.calls.filter((c) => c.operationId === "listPlaceCards").length;

  it("the fresh time is WEB_PLACE_CARDS_BARE_FRESH_MS, by default the default rule's (WEB_API_DEFAULT_FRESH_MS)", () => {
    expect(FRESH).toBe(SETTING_SPECS.placeCardsBareFreshMs.def);
    expect(FRESH).toBe(SETTING_SPECS.apiDefaultFreshMs.def);
  });

  it("no-store from the first read (an empty bays card, eleven good ones): read once, kept for the fresh time, then read again", async () => {
    let clock = NOW.getTime();
    const m = mockOf({ listParkingBays: emptyBays });
    const raw = await m.fetch(`${API_BASE}${PLACE_CARDS_PATH}?at=${AT}`, { headers: {}, signal: new AbortController().signal });
    expect(raw.headers.get("cache-control")).toBe("no-store");
    m.calls.length = 0;
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES, now: () => clock });
    const t0 = clock;
    const a = await readPlaceCardsBundle(cache, "de", AT, {});
    expect(a.roads?.stale).toBe(false);
    for (const dt of [0, 1_000, FRESH / 2, FRESH]) {
      clock = t0 + dt;
      await readPlaceCardsBundle(cache, "de", AT, {});
      expect(bundles(m), `+${String(dt)} ms`).toBe(1);
    }
    clock = t0 + FRESH + 1;
    await readPlaceCardsBundle(cache, "de", AT, {});
    expect(bundles(m)).toBe(2);
  });

  it("every card failed: the no-store bundle is not kept, each view reads", async () => {
    const all = Object.fromEntries(Object.values(PLACE_CARD_PATHS).flatMap((p) => OPS.filter((o) => o.path === p).map((o) => [o.operationId, () => problem(503, "overloaded")])));
    const m = mockOf(all);
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES, now: () => NOW.getTime() });
    for (let i = 0; i < 3; i++) await readPlaceCardsBundle(cache, "de", AT, {});
    expect(bundles(m)).toBe(3);
  });

  it("one card answered of its own is enough to keep it; the cards held from an earlier bundle are not", async () => {
    const cardOps = Object.values(PLACE_CARD_PATHS).flatMap((p) => OPS.filter((o) => o.path === p).map((o) => o.operationId));
    const failing = (keep: string | null) => Object.fromEntries(cardOps.filter((id) => id !== keep).map((id) => [id, () => problem(404, "not-found")]));
    // only the roads card answers, unversioned: the bundle is no-store, and kept for its one card
    const one = mockOf({ ...failing("listRoadConditions"), listRoadConditions: () => ({ ...ok(snap("listRoadConditions")), headers: { etag: "" } }) });
    const c1 = createApiCache({ baseUrl: API_BASE, fetchImpl: one.fetch, env: {}, rules: SITE_CACHE_RULES, now: () => NOW.getTime() });
    for (let i = 0; i < 3; i++) await readPlaceCardsBundle(c1, "de", AT, {});
    expect(bundles(one)).toBe(1);
    // a good bundle, then every card failed: the held cards answer, but the failed bundle is not kept for them
    let fail = false;
    let clock = NOW.getTime();
    const all = mockOf(Object.fromEntries(cardOps.map((id) => [id, (u: URL) => (fail ? problem(503, "overloaded") : id === "listParkingOptions" ? parkingAt(u) : ok(snapshotOf(id) ?? Object.values(OPS.find((o) => o.operationId === id)!.examples)[0]))])));
    const c2 = createApiCache({ baseUrl: API_BASE, fetchImpl: all.fetch, env: {}, rules: SITE_CACHE_RULES, now: () => clock });
    expect((await readPlaceCardsBundle(c2, "de", AT, {})).roads?.stale).toBe(false);
    fail = true;
    clock += 61_000;
    expect((await readPlaceCardsBundle(c2, "de", AT, {})).roads?.stale).toBe(true);
    await readPlaceCardsBundle(c2, "de", AT, {});
    expect(bundles(all)).toBe(3);
  });

  it("a card held from a first bundle that was no-store answers when it fails later", async () => {
    let fail = false;
    let clock = NOW.getTime();
    const m = mockOf({ listParkingBays: emptyBays, listSpeedCameras: () => (fail ? problem(503, "overloaded") : ok(snap("listSpeedCameras"))) });
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES, now: () => clock });
    expect((await readPlaceCardsBundle(cache, "de", AT, {})).speed?.stale).toBe(false);
    fail = true;
    clock += FRESH + 1;
    const b = await readPlaceCardsBundle(cache, "de", AT, {});
    expect(bundles(m)).toBe(2);
    expect([b.speed?.stale, b.speed?.heldMs]).toEqual([true, FRESH + 1]);
    expect(b.roads?.stale).toBe(false);
  });

  it.each(["place", "charging"] as const)("the %s page viewed again within the fresh time: one card read with the bundle, no more API calls than with single reads", async (page) => {
    const views = async (cardsBundle: boolean) => {
      const m = mockOf({ listParkingBays: emptyBays });
      const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES, now: () => NOW.getTime() });
      for (let i = 0; i < 3; i++) {
        if (page === "place") await placePage("de", cardsBundle, {}, m, cache);
        else await resolveChargingPageFromApi("de", SLUG, { cache, now: () => NOW, cardsBundle });
      }
      return m;
    };
    const bundled = await views(true);
    const single = await views(false);
    expect(bundles(bundled)).toBe(1);
    expect(bundled.calls.length).toBeLessThanOrEqual(single.calls.length);
    // repeat views cost no read in either mode: every read is one the first view made, the whereabouts
    // (`/v1/location` at the page's own point) included
    const cached = (m: ApiMock) => m.calls;
    expect(cached(bundled).length).toBe(new Set(cached(bundled).map((c) => c.url.toString())).size);
    expect(cached(single).length).toBe(new Set(cached(single).map((c) => c.url.toString())).size);
    expect(counts(bundled)["describeLocation"]).toBe(counts(single)["describeLocation"]);
  });
});

describe("the mock's bundle answers as the API's (listPlaceCards' contract)", () => {
  const AT = "50.93836,6.95513";
  const ask = async (r: Readonly<Record<string, (url: URL) => MockReply>>, query = `at=${AT}`) => {
    const m = createApiMock({ fields: ["StopBoard.slug"], respond: { listParkingOptions: parkingAt, ...r } });
    const a = await m.fetch(`${API_BASE}${PLACE_CARDS_PATH}?${query}`, { headers: {}, signal: new AbortController().signal });
    return { m, status: a.status, cc: a.headers.get("cache-control"), etag: a.headers.get("etag") };
  };
  const cardIds = Object.values(PLACE_CARD_PATHS).flatMap((p) => OPS.filter((o) => o.path === p).map((o) => o.operationId));

  it("every card answered: max-age=60 and an ETag", async () => {
    const a = await ask({});
    expect([a.status, a.cc]).toEqual([200, "private, max-age=60"]);
    expect(a.etag).toMatch(/^"[0-9a-f]{32}"$/u);
    a.m.assertClean();
  });

  it.each([503, 500, 429, 408])("a card failed for a passing cause (%d): at most 15 s", async (status) => {
    expect((await ask({ listSpeedCameras: () => problem(status, "passing") })).cc).toBe("private, max-age=15");
  });

  it.each([404, 403])("a card refused for good (%d): the normal max-age", async (status) => {
    expect((await ask({ listSpeedCameras: () => problem(status, "refused") })).cc).toBe("private, max-age=60");
  });

  it("every card failed, or an answered card with no validator: no-store", async () => {
    expect((await ask(Object.fromEntries(cardIds.map((id) => [id, () => problem(503, "overloaded")])))).cc).toBe("no-store");
    expect((await ask({ listSpeedCameras: () => ({ ...ok(snap("listSpeedCameras")), headers: { etag: "" } }) })).cc).toBe("no-store");
  });

  it("meta.attribution: every family the answered cards credit, once, in the order of the cards; a failed card credits nothing", async () => {
    type Credit = { family: string };
    const credited = (id: string, families: readonly string[]) => () => {
      const s = snap(id);
      return ok({ ...s, meta: { ...s.meta, attribution: families.map((family) => ({ family })) } });
    };
    const read = async (r: Readonly<Record<string, (url: URL) => MockReply>>) => {
      const m = createApiMock({ fields: ["StopBoard.slug"], respond: { listParkingOptions: parkingAt, ...r } });
      const a = await m.fetch(`${API_BASE}${PLACE_CARDS_PATH}?at=${AT}`, { headers: {}, signal: new AbortController().signal });
      const b = (await a.json()) as { data: Record<string, { status: number; answer: { meta?: { attribution?: Credit[] } } }>; meta: { attribution: Credit[] } };
      return { cards: b.data, families: b.meta.attribution.map((x) => x.family) };
    };
    // roads (the first card) credits zz_shared and zz_roads; speed credits zz_shared again and zz_speed
    const both = await read({ listRoadConditions: credited("listRoadConditions", ["zz_shared", "zz_roads"]), listSpeedCameras: credited("listSpeedCameras", ["zz_shared", "zz_speed"]) });
    expect(both.families.slice(0, 2)).toEqual(["zz_shared", "zz_roads"]);
    expect(both.families.filter((f) => f === "zz_shared")).toHaveLength(1);
    expect(both.families).toContain("zz_speed");
    expect(new Set(both.families).size).toBe(both.families.length);
    // exactly the answered cards' families
    const answered = Object.values(both.cards).filter((c) => c.status === 200).flatMap((c) => (c.answer.meta?.attribution ?? []).map((x) => x.family));
    expect(new Set(both.families)).toEqual(new Set(answered));
    // speed failed: its own family goes, the one another card credits stays
    const failed = await read({ listRoadConditions: credited("listRoadConditions", ["zz_shared", "zz_roads"]), listSpeedCameras: () => problem(503, "overloaded") });
    expect(failed.families).not.toContain("zz_speed");
    expect(failed.families).toContain("zz_shared");
  });

  it("the ETag stands for each failed card's status", async () => {
    const tags = await Promise.all([ask({}), ask({ listSpeedCameras: () => problem(503, "x") }), ask({ listSpeedCameras: () => problem(429, "x") }), ask({ listSpeedCameras: () => problem(503, "x") })]);
    expect(new Set(tags.map((t) => t.etag)).size).toBe(3);
    expect(tags[1]!.etag).toBe(tags[3]!.etag);
  });

  it("a city outside 2 to 60 characters is refused with 400, no card answered", async () => {
    for (const city of ["K", "x".repeat(61)]) {
      const a = await ask({}, `at=${AT}&city=${encodeURIComponent(city)}`);
      expect(a.status, city).toBe(400);
      expect(a.m.refused).toEqual(["listPlaceCards: city"]);
    }
    // 60 characters are code points: a name of 60 astral characters (120 UTF-16 units) is a valid city
    expect((await ask({}, `at=${AT}&city=${encodeURIComponent("𝔄".repeat(60))}`)).status).toBe(200);
  });
});

describe("the site never sends a city the bundle refuses", () => {
  it.each([
    ["K", false],
    ["x".repeat(61), false],
    ["", false],
    ["Köln", true],
    ["x".repeat(60), true],
    ["𝔄".repeat(60), true],
    ["𝔄".repeat(61), false],
  ] as const)("the town %j: city sent %s, the bundle answered", async (town, sent) => {
    const m = mockOf();
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES });
    const r = await readPlaceCardsBundle(cache, "de", "50.93836,6.95513", { town });
    const call = m.calls.find((c) => c.operationId === "listPlaceCards")!;
    expect(call.url.searchParams.get("city")).toBe(sent ? town : null);
    expect(m.refused).toEqual([]);
    expect(r.roads).not.toBeNull();
  });
});

describe("the API language", () => {
  it("German asks de, every other of the 22 site languages en: one function for the single reads and the bundle", () => {
    expect(LIVE_LANGS.map((l) => [l, apiLangOf(l)])).toEqual(LIVE_LANGS.map((l) => [l, l === "de" ? "de" : "en"]));
    // and no module keeps a mapping of its own
    const src = join(import.meta.dirname, "..", "src");
    const own = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((f) => f.endsWith(".ts") && f !== join("api", "client.ts"))
      .filter((f) => /lang === "de" \? "de" : "en"/u.test(readFileSync(join(src, f), "utf8")));
    expect(own).toEqual([]);
  });
});

describe("the rollback setting", () => {
  it("WEB_PLACE_CARDS_BUNDLE: on by default, 0 or 1, anything else refused", () => {
    expect(SETTING_SPECS.placeCardsBundle).toMatchObject({ env: "WEB_PLACE_CARDS_BUNDLE", def: 1, min: 0, max: 1 });
    expect(PLACE_CARDS_BUNDLE).toBe(true);
    expect(readSettings({ WEB_PLACE_CARDS_BUNDLE: "0" }).placeCardsBundle).toBe(0);
    expect(readSettings({ WEB_PLACE_CARDS_BUNDLE: "1" }).placeCardsBundle).toBe(1);
    for (const v of ["2", "on", "true", "-1"]) expect(() => readSettings({ WEB_PLACE_CARDS_BUNDLE: v }), v).toThrow(/WEB_PLACE_CARDS_BUNDLE/u);
  });

  it("a page that names no mode follows the setting: the bundle", async () => {
    const m = mockOf();
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES });
    await resolvePlacePageFromApi("de", "koeln", { cache, now: () => NOW });
    expect(counts(m)["listPlaceCards"]).toBe(1);
  });
});

describe("the bundle in the site cache", () => {
  const body = (cards: Record<string, unknown>) => ({ data: cards, meta: { generatedAt: NOW.toISOString(), attribution: [] }, links: {} });
  const fakeFetch = (cc: string, calls: string[]): ApiFetch => (url) => {
    calls.push(url);
    return Promise.resolve({ status: 200, headers: { get: (n: string) => (n === "content-type" ? "application/json" : n === "cache-control" ? cc : null) }, json: () => Promise.resolve(body({})) });
  };

  it("reads Cache-Control: no-store, else max-age", () => {
    expect(cacheControlOf("public, max-age=20")).toEqual({ noStore: false, maxAgeMs: 20_000 });
    // the API answers the site key private (for the key holder, not a shared cache between): the site keeps it as its own
    expect(cacheControlOf("private, max-age=15")).toEqual({ noStore: false, maxAgeMs: 15_000 });
    expect(cacheControlOf("no-store")).toEqual({ noStore: true });
    expect(cacheControlOf(null)).toEqual({ noStore: false });
  });

  it("is fresh no longer than its max-age, the rule's fresh time its ceiling", async () => {
    let clock = 0;
    const calls: string[] = [];
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: fakeFetch("max-age=10", calls), env: {}, rules: SITE_CACHE_RULES, now: () => clock });
    await cache.get(PLACE_CARDS_PATH, { at: "1,2" }, {});
    clock = 10_000;
    await cache.get(PLACE_CARDS_PATH, { at: "1,2" }, {});
    expect(calls).toHaveLength(1);
    clock = 10_001;
    await cache.get(PLACE_CARDS_PATH, { at: "1,2" }, {});
    expect(calls).toHaveLength(2);
    const long: string[] = [];
    const capped = createApiCache({ baseUrl: API_BASE, fetchImpl: fakeFetch("max-age=86400", long), env: {}, rules: SITE_CACHE_RULES, now: () => clock });
    await capped.get(PLACE_CARDS_PATH, { at: "1,2" }, {});
    clock += SITE_CACHE_RULES[PLACE_CARDS_PATH]!.freshMs + 1;
    await capped.get(PLACE_CARDS_PATH, { at: "1,2" }, {});
    expect(long).toHaveLength(2);
  });

  it("another path's max-age is not read: the rule alone keeps it", async () => {
    let clock = 0;
    const calls: string[] = [];
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: fakeFetch("no-store", calls), env: {}, rules: SITE_CACHE_RULES, now: () => clock });
    await cache.get("/v1/road-conditions", { at: "1,2" }, {});
    clock = 1_000;
    await cache.get("/v1/road-conditions", { at: "1,2" }, {});
    expect(calls).toHaveLength(1);
  });

  it("is a card read: the limiter's card lane, under the caller's deadline, holding the bundle's permits", async () => {
    const lanes: [ApiLane, number, number | undefined][] = [];
    const limiter: ApiLimiter = { acquire: (lane, waitMs, permits) => (lanes.push([lane, waitMs, permits]), Promise.resolve(() => undefined)), stats: () => ({ max: 4, inFlight: 0, background: 0, queued: 0 }) };
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: fakeFetch("max-age=10", []), env: {}, rules: SITE_CACHE_RULES, limiter });
    await readPlaceCardsBundle(cache, "de", "1,2", { timeoutMs: 1_200 });
    expect(lanes.map((l) => l[0])).toEqual(["card"]);
    expect(lanes[0]![1]).toBeLessThanOrEqual(1_200);
    expect(PLACE_CARDS_BUNDLE_PERMITS).toBe(4);
    expect(lanes[0]![2]).toBe(PLACE_CARDS_BUNDLE_PERMITS);
  });

  it("keeps of each card what the site keeps of its own operation's answer; a failed card as it came", () => {
    const weather = snap("getWeatherRisk");
    const fc = Array.from({ length: ROAD_FORECAST_READ + 3 }, (_, i) => ({ station: String(i) }));
    const cards = {
      weather: { status: 200, answer: { ...weather, data: { ...weather.data, roadForecast: fc }, links: { self: "/v1/weather-risk" } } },
      speed: { status: 429, answer: problem(429, "rate-limited").body },
    };
    const kept = trimSiteAnswer(PLACE_CARDS_PATH, body(cards)) as { data: Record<string, { status: number; answer: Record<string, unknown> }> };
    expect(kept.data["weather"]!.answer).toEqual(trimSiteAnswer("/v1/weather-risk", cards.weather.answer));
    expect((kept.data["weather"]!.answer["data"] as { roadForecast: unknown[] }).roadForecast).toHaveLength(ROAD_FORECAST_READ);
    expect(kept.data["weather"]!.answer["links"]).toBeUndefined();
    expect(kept.data["speed"]).toEqual(cards.speed);
  });
});
