/**
 * The rows of a municipality's speed-check list that name a street and give no point (measuring sites, a yearly
 * statistic's cameras, announced checks): listed in the place page's speed card as what they are, without a distance or
 * a map link, each once and each source credited, and never waited for longer than their own short time; and the DWD's own English headline of a
 * warning on the English page. Rows, families and credits are SYNTHETIC on the recorded answers' shape.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { placeCardsArea, renderPlaceCards } from "../src/features/place/set.js";
import type { PlaceCardReads } from "../src/features/place/reads.js";
import { checkDays, checkedDirection, checkPlace, oldListOf, PLACE_SPEED_TOWN_WAIT_MS, readTownSpeed, townSpeedRows, withTownRead } from "../src/blocks/speed-town.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { slugCardsFromApi } from "../src/lib/place-api.js";
import { cachedPlaceIndex, clearHeldPlaceIndex } from "../src/lib/place-catalogue.js";
import { PLACE_PAGE_CARDS_MS } from "../src/lib/place-page.js";
import { readSettings } from "../src/lib/settings.js";
import { API_BASE, createApiMock, RELEASE_A, snapshotOf } from "./api-mock.js";
import { catalogueOf } from "./place-api-fake.js";

type Row = Record<string, unknown>;
type Env = { data: Record<string, unknown>; meta: BlockRead["meta"] };
const NOW = new Date("2026-12-23T11:00:00Z");
const NONE: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null };
const s = snapshotOf<Env>("listSpeedCameras")!;
const osm = s.data["osm"] as Row[];
const credit = (family: string, line: string): BlockRead["meta"]["attribution"][number] => ({ ...s.meta.attribution[0]!, family, domain: "roads", publisher: line, text: line, shareAlike: false, shareAlikeOffer: null });
const TOWN_A = credit("town_a", "Stadt Beispielstadt (Testzeile A)");
const TOWN_B = credit("town_b", "Stadt Beispielstadt (Testzeile B)");
const read = (official: Row[], osmRows: Row[], o: Partial<BlockRead> = {}, attribution = s.meta.attribution, total = official.length): BlockRead => ({
  data: { official, officialTotal: total, osm: osmRows, osmTotal: osmRows.length },
  meta: { ...s.meta, attribution, notesByFamily: {} },
  heldMs: 0,
  stale: false,
  ...o,
});
const street = (id: string, name: string, day: string, o: Row = {}): Row => ({ ...osm[0]!, id, kind: "mobile_announced", street: name, locationLabel: null, limitKmh: null, firstDay: day, lastDay: day, location: null, sourceFamily: "town_a", ...o });
const page = (reads: Partial<PlaceCardReads>, lang: Lang = "de"): string => renderPlaceCards(lang, { ...NONE, ...reads }, { label: "Beispielstadt", slug: "beispielstadt", now: NOW });
const card = (html: string, id: string): string => {
  const at = html.lastIndexOf("<article", html.indexOf(`id="pcard-${id}"`));
  return at < 0 ? "" : html.slice(at, html.indexOf("</article>", at) + "</article>".length);
};
const lines = (html: string): string[] => all(html, "li").map(text);
const town = [
  street("se:1", "Musterstraße", "2026-12-22"),
  street("se:2", "Musterstraße", "2026-12-23"),
  street("se:3", "Musterstraße", "2026-12-29", { sourceFamily: "town_b" }),
  street("se:4", "Beispielallee", "2026-12-24", { limitKmh: 30 }),
];

describe("the rows by street of a municipality's speed-check list", () => {
  it("asks the API by the municipality's eight-digit key, and nothing without one", async () => {
    const m = createApiMock();
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
    expect(await readTownSpeed(cache, "de", "50.94,6.96", undefined)).toBeUndefined();
    expect(await readTownSpeed(cache, "de", "50.94,6.96", "05315")).toBeUndefined();
    expect(m.calls).toHaveLength(0);
    await readTownSpeed(cache, "de", "50.94,6.96", "05315000");
    expect(m.calls.map((c) => [c.url.pathname, c.url.searchParams.get("ags")])).toEqual([["/v1/speed-cameras", "05315000"]]);
  });

  it("a card of streets alone: today's and coming days, the ended one gone, a street once, both sources credited, no radius and no map link", () => {
    const html = card(page({ speed: read([], []), speedTown: read(town, [], {}, [TOWN_A, TOWN_B]) }), "speed");
    const mine = lines(html).filter((l) => l.includes("Musterstraße") || l.includes("Beispielallee"));
    expect(mine).toHaveLength(2);
    expect(mine[0]).toContain(`${checkDays("de", town[1]!, NOW)!}; ${checkDays("de", town[2]!, NOW)!}`);
    expect(mine[0]).not.toContain("22.");
    expect(mine[1]).toContain("30 km/h");
    expect(html).toContain(TOWN_A.text);
    expect(html).toContain(TOWN_B.text);
    expect(text(first(html, ".pcard__at")!)).toBe("Beispielstadt");
    expect(html).not.toContain("openstreetmap.org/?");
    expect(text(first(html, ".pcard__notice")!)).toBe(BLOCKS_COPY.de.place.speed.notice);
  });

  it("beside the ring's sites: streets first, the located sites keep their map links, the first page in view and the rest folded", () => {
    const many = Array.from({ length: 7 }, (_, i) => street(`se:${String(i)}`, `Weg ${String(i)}`, "2026-12-24"));
    const sites = osm.slice(0, 3).map((x, i) => ({ ...x, limitKmh: 30 + 10 * i }));
    const html = card(page({ speed: read([], sites), speedTown: read(many, sites, {}, [TOWN_A]) }), "speed");
    const rows = lines(html).filter((l) => l.includes("km/h") || l.includes("Weg "));
    expect(rows).toHaveLength(10);
    expect(rows.slice(0, 7).every((l, i) => l.includes(`Weg ${String(i)}`))).toBe(true);
    expect(lines(html.slice(0, html.indexOf("<details")))).toHaveLength(3);
    expect(html).toContain("openstreetmap.org/?");
  });

  it("a row the card already lists is not listed again, and a located row of the town's answer is the ring's alone", () => {
    const placed = street("se:9", "Platz", "2026-12-24", { location: { lat: 50.94, lon: 6.96 } });
    const r = read([placed, town[1]!], []);
    expect(townSpeedRows(r, [], NOW).rows.map((x) => x["id"])).toEqual(["se:2"]);
    expect(townSpeedRows(r, [town[1]!], NOW).rows).toEqual([]);
  });

  it("without a key the card is the circle's, with its radius; only ended checks: no card; a list that did not come is said", () => {
    const ring = { speed: read([], osm.slice(0, 2)) };
    const base = page(ring);
    const { townUnread } = BLOCKS_COPY.de.place.speed;
    expect(base).not.toContain(townUnread);
    expect(all(card(page({ ...ring, speedTown: null }), "speed"), ".pcard__note").map(text)).toContain(townUnread);
    expect(card(page({ speed: read([], []), speedTown: null }), "speed")).toContain(townUnread);
    expect(page({ ...ring, speedTown: read([town[0]!], []) })).toBe(base);
    expect(text(first(card(base, "speed"), ".pcard__at")!)).toMatch(/5,0\skm/u);
    expect(page({ speed: read([], []), speedTown: read([town[0]!], []) })).not.toContain('id="pcard-speed"');
  });

  it.each(LIVE_LANGS)("%s: a list longer than the answer says how many are not listed", (lang) => {
    const html = card(page({ speed: read([], []), speedTown: read([town[1]!], [], {}, [TOWN_A], 12) }, lang), "speed");
    expect(all(html, ".pcard__note").map(text)).toContain(fill(BLOCKS_COPY[lang].place.speed.moreTown, { n: 11 }));
  });

  const site = (id: string, name: string, o: Row = {}): Row => street(id, name, "", { kind: "measuring_site", firstDay: null, lastDay: null, direction: null, dataAsOf: "2026-09-30", ...o });
  const linesOf = (rows: Row[], lang: Lang = "de"): string[] => lines(card(page({ speed: read([], []), speedTown: read(rows, [], {}, [TOWN_A]) }, lang), "speed")).filter((l) => l.includes("Musterring"));

  it("measuring sites: the direction is printed, two directions are two lines, rows that read the same are one", () => {
    const rows = [
      site("a1", "Musterring", { direction: "in Fahrtrichtung Beispielheim" }),
      site("a2", "Musterring", { direction: "Nebenort" }),
      site("a3", "Musterring", { direction: "Nebenort" }),
      site("a4", "Musterring"),
      site("a5", "Musterring"),
    ];
    const got = linesOf(rows);
    expect(got).toHaveLength(3);
    expect(got.every((l) => l.startsWith(BLOCKS_COPY.de.place.speed.kinds.measuring_site))).toBe(true);
    expect(got[0]).toContain("Musterring · Richtung Beispielheim");
    expect(got[1]).toContain("Musterring · Richtung Nebenort");
    expect(got[2]).not.toContain("Richtung");
    expect(got.join(" ")).not.toContain(BLOCKS_COPY.de.place.speed.kinds.mobile_announced);
  });

  it("names the street and the district beside it, and prints no bare degrees as a direction", () => {
    expect(linesOf([site("b1", "Musterring 80-86", { locationLabel: "Altdorf" })])[0]).toContain("Musterring 80-86, Altdorf");
    expect(checkPlace({ street: "Musterring", locationLabel: "Musterring, Höhe 5" })).toBe("Musterring, Höhe 5");
    expect(checkPlace({ street: null, locationLabel: "Musterbrücke" })).toBe("Musterbrücke");
    expect(checkPlace({ street: null, locationLabel: null })).toBeNull();
    expect(checkedDirection({ direction: "250" })).toBeNull();
    expect(checkedDirection({ direction: "in FR. Altdorf" })).toBe("Altdorf");
  });

  it.each(LIVE_LANGS)("%s: a camera of an old yearly statistic says its year, one of another old list that its data is old, a current one neither", (lang) => {
    const w = BLOCKS_COPY[lang].place.speed;
    const fixed = (id: string, o: Row): Row => site(id, "Musterring", { kind: "fixed", ...o });
    expect(linesOf([fixed("y", { dataAsOf: "2023-12-31", staleYear: 2023 })], lang)[0]).toContain(fill(w.yearly, { year: "2023" }));
    expect(linesOf([fixed("o", { dataAsOf: "2024-02-21", staleYear: 2024 })], lang)[0]).toContain(fill(w.stale, { year: "2024" }));
    expect(linesOf([fixed("n", { dataAsOf: "2026-11-01", staleYear: null })], lang)[0]).not.toMatch(/20\d\d/u);
  });

  it("an answer held past a list's twelve months still tells its age from the list's own day", () => {
    expect(oldListOf({ dataAsOf: "2025-12-22", staleYear: null }, NOW)).toEqual({ year: "2025", yearly: false });
    expect(oldListOf({ dataAsOf: "2025-12-24", staleYear: null }, NOW)).toBeNull();
    expect(oldListOf({ dataAsOf: null, staleYear: null }, NOW)).toBeNull();
  });

  it("a span names both its days, another year is written out, and a kept town answer makes the card say so", () => {
    expect(checkDays("de", street("x", "A", "2026-12-28", { lastDay: "2027-01-02" }), NOW)).toMatch(/28.*–.*2027/u);
    expect(checkDays("de", { ...town[1]!, kind: "fixed" }, NOW)).toBeNull();
    const merged = withTownRead(read([], []), read([town[1]!], [], { stale: true }, [TOWN_A]));
    expect(merged.stale).toBe(true);
    expect(merged.meta.attribution.map((a) => a.family)).toEqual([...s.meta.attribution.map((a) => a.family), "town_a"]);
  });
});

describe("the municipality's list hangs, everything else answers", () => {
  afterEach(() => {
    vi.useRealTimers();
    clearHeldPlaceIndex();
  });
  const AGS = "05315000";
  /** The API whose one read by key never answers. */
  const hanging = () => {
    const m = createApiMock({ offered: RELEASE_A, fields: "all", respond: { listCatalogue: catalogueOf([["koeln", "Köln", AGS]]) } });
    let asked = 0;
    const fetchImpl: typeof m.fetch = (url, init) => {
      if (!String(url).includes(`ags=${AGS}`)) return m.fetch(url, init);
      asked += 1;
      return new Promise<never>((_, reject) => (init as { signal?: AbortSignal }).signal?.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }))));
    };
    return { cache: createApiCache({ baseUrl: API_BASE, fetchImpl, env: {} }), asked: () => asked };
  };

  it("the place page has its cards after this read's own wait, well inside the page's", async () => {
    const { cache, asked } = hanging();
    await cachedPlaceIndex(cache);
    vi.useFakeTimers();
    let html = "";
    void slugCardsFromApi("de", "koeln", { cache, index: cache, timeoutMs: 2_000 }).then((a) => (html = a.kind === "place" ? a.place.html : a.kind));
    await vi.advanceTimersByTimeAsync(PLACE_SPEED_TOWN_WAIT_MS + 50);
    expect(asked()).toBe(1);
    expect(html).toContain('id="pcard-speed"');
    expect(PLACE_SPEED_TOWN_WAIT_MS * 2).toBeLessThanOrEqual(PLACE_PAGE_CARDS_MS);
  });

  it("the cards of a point likewise", async () => {
    const { cache, asked } = hanging();
    vi.useFakeTimers();
    let html = "";
    void placeCardsArea(cache, "de", "50.93836,6.95513", "Köln", { timeoutMs: 2_000, place: { label: "Köln", slug: "koeln", ags: AGS }, regionLead: true }).then((a) => (html = a.kind === "ok" ? a.html : a.kind));
    await vi.advanceTimersByTimeAsync(PLACE_SPEED_TOWN_WAIT_MS + 50);
    expect(asked()).toBe(1);
    expect(html).toContain('id="pcard-speed"');
  });

  it("a wait over half of the page's own for its cards is refused at start", () => {
    expect(() => readSettings({ WEB_PLACE_SPEED_TOWN_WAIT_MS: "751" })).toThrow(/WEB_PLACE_SPEED_TOWN_WAIT_MS \(751\) must be at most half of WEB_PLACE_PAGE_CARDS_MS \(1500\)/u);
    expect(readSettings({ WEB_PLACE_SPEED_TOWN_WAIT_MS: "750" }).placeSpeedTownWaitMs).toBe(750);
  });
});

describe("a warning's headline in the page's language", () => {
  const w = snapshotOf<Env>("getWeatherRisk")!;
  const EN = { ...credit("dwd_warnings_en", "DWD English (test line)"), domain: "weather" };
  const DE = { ...credit("dwd_warnings", "DWD (Testzeile)"), domain: "weather" };
  const english = { headline: "Official WARNING of ICE", description: null, instruction: null, unaltered: true, sourceFamily: "dwd_warnings_en" };
  const weather = (e: unknown): BlockRead => ({
    data: { ...w.data, roadForecast: [], warnings: [{ level: 1, headline: "Amtliche WARNUNG vor FROST", english: e, validity: { until: "2026-12-24T09:00:00Z" }, sourceFamily: "dwd_warnings" }] },
    meta: { ...w.meta, attribution: [DE, EN], notesByFamily: {} },
    heldMs: 0,
    stale: false,
  });
  const warnings = (lang: Lang, e: unknown): string => card(page({ weather: weather(e) }, lang), "warnings");
  /** The card less its folds: the DWD's German text stands behind one, on a page without its text in the page's language. */
  const inView = (html: string): string => html.replace(/<details[\s\S]*?<\/details>/gu, "");

  it("the English page prints the DWD's English headline with its credit; the German one its German", () => {
    const en = warnings("en", english);
    expect(en).toContain(english.headline);
    expect(en).not.toContain("FROST");
    // the card counts the warnings: the summary line stands for both texts, once (steward 2026-12-23, `dwd-credit.test.ts`)
    expect(en.split("Datenbasis: Deutscher Wetterdienst, zusammengefasst")).toHaveLength(2);
    const de = warnings("de", english);
    expect(de).toContain("Amtliche WARNUNG vor FROST");
    expect(de).not.toContain(english.headline);
    expect(de).not.toContain(EN.text);
  });

  it("no English text, or one not proven the DWD's own: what it warns of in our words, the German text behind the fold, no English credit", () => {
    for (const e of [null, undefined, { ...english, unaltered: false }]) {
      const en = warnings("en", e);
      expect(inView(en)).not.toContain("FROST");
      expect(inView(en)).toContain(BLOCKS_COPY.en.hazards.frost);
      expect(en).toContain("Amtliche WARNUNG vor FROST");
      expect(en).not.toContain(english.headline);
      expect(en).toContain(BLOCKS_COPY.en.place.warnings.level["1"]);
      expect(en).not.toContain(EN.text);
    }
  });

  it.each(LIVE_LANGS.filter((l) => l !== "de" && l !== "en"))("%s: what it warns of in the page's words, the German text behind the fold", (lang) => {
    const html = warnings(lang, english);
    expect(inView(html)).not.toContain("FROST");
    expect(inView(html)).toContain(BLOCKS_COPY[lang].hazards.frost);
    expect(html).toContain("Amtliche WARNUNG vor FROST");
    expect(html).not.toContain(english.headline);
  });
});
