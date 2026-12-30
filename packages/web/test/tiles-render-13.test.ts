/**
 * The home's tile renderer (`src/home/tiles/`, viafrei-web#13), part by part, beyond the proposed example's own
 * shapes (`home-tiles-13.test.ts`): the report places in German and in another language, the time words, the places,
 * lifts, station, punctuality and jams tiles in their edge states. Every part here is SYNTHETIC, built on the frame of
 * the proposed GET /v1/germany/now example (its meta and attribution lines).
 */
import { describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { asGermanyNow, type GermanyNow, type NowReport, type NowTiles } from "../src/home/germany-now.js";
import type { NowSeen } from "../src/shared/answer-meta.js";
import { aged } from "../src/home/tiles/part.js";
import type { RenderContext } from "../src/shared/render-context.js";
import { renderTile } from "../src/home/tiles/render.js";
import { TILE_SOURCE_ROWS } from "../src/home/tiles/rules.js";
import { duration, momentText } from "../src/shared/moments.js";
import { junctionOf } from "../src/home/report-text.js";
import { HOME_COPY, tt } from "../src/home/copy.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { motorwayPath } from "../src/site/motorways.js";
import { placePath } from "../src/site/places.js";
import { stationPath } from "../src/site/stations.js";
import type { Lang } from "../src/site/pages.js";
import { exampleOf } from "./api-mock.js";

const base = (): GermanyNow => {
  const now = asGermanyNow(exampleOf("getGermanyNow", "example"));
  if (now === null) throw new Error("the tile example does not read");
  return now;
};
const NOW = base();
const GENERATED = NOW.meta.generatedAt;
const ctx = (lang: Lang = "en", meta: GermanyNow["meta"] = NOW.meta, heldS = 0): RenderContext => ({ lang, meta, heldS });
const SEEN: NowSeen = { at: GENERATED, ageS: 60, staleAfterS: 900, stale: false };
const STALE: NowSeen = { at: "2026-03-29T20:00:00Z", ageS: 14_400, staleAfterS: 900, stale: true };
const ok = <F>(sources: readonly string[], figures: F, seen: NowSeen = SEEN) => ({ outcome: "ok" as const, cadenceSeconds: 60, seen, sources: [...sources], missingSources: [], figures });
const html = (id: Parameters<typeof renderTile>[0], tiles: NowTiles, c: RenderContext = ctx()) => renderTile(id, tiles, c)?.html ?? "";
const txt = (h: string, sel: string): string => {
  const e = first(h, sel);
  return e === null ? "" : text(e);
};
const FAMILY = NOW.meta.attribution[0]?.family ?? "roads_alpha";

const report = (o: Partial<NowReport> & { place: NowReport["place"] }): NowReport => ({
  rank: 1,
  kind: "closure",
  what: "Markierungsarbeiten",
  whatVerbatim: "A9 - Markierungsarbeiten",
  road: "A9",
  direction: null,
  whereRaw: null,
  since: null,
  until: null,
  delaySeconds: null,
  seen: SEEN,
  sourceFamily: FAMILY,
  alsoSourceFamilies: [],
  location: null,
  ...o,
});
const place = (o: Partial<NowReport["place"]>): NowReport["place"] => ({ kind: "none", text: null, name: null, metres: null, why: null, ...o });
const reports = (items: NowReport[], lang: Lang = "en") => html("reports", { reports: ok([FAMILY], { items }) }, ctx(lang));
const whereOf = (h: string): string[] => all(h, ".report__where").map((e) => text(e));

describe("the words for spans and moments", () => {
  it("duration: seconds, minutes, hours and days, coarse, with the decimal comma but in English", () => {
    expect([30, 600, 9_000, 259_200].map((x) => duration("en", x))).toEqual(["30 s", "10 min", "2.5 h", "3.0 d"]);
    expect(duration("de", 9_000)).toBe("2,5 h");
    expect(duration("en", -5)).toBe("0 s");
  });

  it("momentText: today, yesterday, tomorrow, a weekday within the week, else the date", () => {
    const ref = new Date("2026-03-30T10:00:00Z");
    const at = (iso: string) => momentText("en", new Date(iso), ref);
    const t = HOME_COPY.en.tiles as Readonly<Record<string, string>>;
    expect(at("2026-03-30T08:00:00Z")).toBe((t["moment.today"] ?? "").replace("{t}", "10:00"));
    expect(at("2026-03-29T08:00:00Z")).toBe((t["moment.yesterday"] ?? "").replace("{t}", "10:00"));
    expect(at("2026-03-31T08:00:00Z")).toBe((t["moment.tomorrow"] ?? "").replace("{t}", "10:00"));
    expect(at("2026-03-26T09:00:00Z")).toBe((t["moment.weekday"] ?? "").replace("{w}", "Thursday").replace("{t}", "10:00"));
    expect(at("2026-01-02T09:00:00Z")).toBe((t["moment.date"] ?? "").replace("{d}", "2 January 2026").replace("{t}", "10:00"));
  });

  it("tt: fills each hole raw; a hole left unfilled is an error in every language, never printed", () => {
    expect(tt("en", "moment.today", { t: "<b>" })).toBe((HOME_COPY.en.tiles["moment.today"] ?? "").replace("{t}", "<b>"));
    for (const lang of ["de", "en", "fr"] as const) expect(() => tt(lang, "moment.today")).toThrow("home copy: 'moment.today' needs {t} and none was given");
  });

  it("aged: grows the age by the time held, turns stale past the threshold; an unknown age or nothing held stays", () => {
    expect(aged(SEEN, 0)).toBe(SEEN);
    const unknown = { ...SEEN, ageS: null };
    expect(aged(unknown, 600)).toBe(unknown);
    expect(aged(SEEN, 600)).toEqual({ ...SEEN, ageS: 660, stale: false });
    expect(aged(SEEN, 900)).toEqual({ ...SEEN, ageS: 960, stale: true });
  });

  it("junctionOf: an exit, an interchange (AK, AD), or a plain name, its motorway suffix cut", () => {
    expect(junctionOf("AS Allershausen")).toEqual({ kind: "exit", name: "Allershausen" });
    expect(junctionOf("AK Neufahrn (A 92)")).toEqual({ kind: "interchange", name: "Neufahrn" });
    expect(junctionOf("AD Holledau")).toEqual({ kind: "interchange", name: "Holledau" });
    expect(junctionOf(" Freising (A92) ")).toEqual({ kind: null, name: "Freising" });
  });
});

describe("a report's place", () => {
  it("a junction: at it within 2 km, near it beyond, an exit or an interchange, linked to its exit page on a motorway of the register", () => {
    const at = reports([report({ place: place({ kind: "junction", name: "AS Allershausen", metres: 1_200, exitSlugs: ["allershausen"] }) })]);
    expect(first(at, `a[href="${motorwayPath("en", "A9")}/allershausen"]`)).not.toBeNull();
    expect(whereOf(at)[0]).toContain("Allershausen");
    const near = reports([report({ place: place({ kind: "junction", name: "AK Neufahrn", metres: 7_400 }) })]);
    expect(whereOf(near)[0]).toMatch(/7 km/u);
    expect(whereOf(near)[0]).toContain("Neufahrn");
    const plainAt = reports([report({ place: place({ kind: "junction", name: "Freising", metres: 900 }) })]);
    const plainNear = reports([report({ place: place({ kind: "junction", name: "Freising", metres: 4_100 }) })]);
    expect(whereOf(plainAt)[0]).toContain("Freising");
    expect(whereOf(plainNear)[0]).toMatch(/4 km/u);
    // a road outside the register is not linked; no metres, no place
    const off = reports([report({ road: "A999", place: place({ kind: "junction", name: "AS X", metres: 100, exitSlugs: ["x"] }) })]);
    expect(all(off, ".report__where a")).toEqual([]);
    expect(whereOf(reports([report({ what: null, place: place({ kind: "junction", name: "AS X", metres: null }) })]))).toEqual([]);
  });

  it("each junction phrase in the page's own words: at or near an interchange, a note going to its other place", () => {
    const W = HOME_COPY.en.tiles;
    const head = (k: string): string => (W[k] ?? "?").split("{")[0] ?? "?";
    const atAk = whereOf(reports([report({ what: null, place: place({ kind: "junction", name: "AK Beispielkreuz", metres: 800 }) })]))[0] ?? "";
    expect(atAk.startsWith(head("where.atInterchange"))).toBe(true);
    expect(atAk).toContain("Beispielkreuz");
    const nearAk = whereOf(reports([report({ what: null, place: place({ kind: "junction", name: "AK Beispielkreuz", metres: 6_300 }) })]))[0] ?? "";
    expect(nearAk.startsWith(head("where.nearInterchange"))).toBe(true);
    expect(nearAk).toMatch(/6 km/u);
    const to = whereOf(reports([report({ what: null, place: place({ kind: "note", text: "AS Beispielstadt (in Richtung Musterhausen)" }) })]))[0] ?? "";
    const [, tail] = (W["where.goingTo"] ?? "").split("{j}");
    expect(to).toContain("Musterhausen");
    expect(to).toContain((tail ?? "?").split("{x}")[0] ?? "?");
    const from = whereOf(reports([report({ what: null, place: place({ kind: "note", text: "AS Beispielstadt (aus Richtung Musterhausen)" }) })]))[0] ?? "";
    expect(from).not.toBe(to);
  });

  it("a section between two named ends: each end in the page's words; a sentence is left out and said to be German only", () => {
    const sec = reports([report({ place: place({ kind: "section", text: "AS Allershausen - AD Holledau", exitSlugs: ["allershausen", null] }) })]);
    expect(whereOf(sec)[0]).toContain("Allershausen");
    expect(whereOf(sec)[0]).toContain("Holledau");
    expect(first(sec, `a[href="${motorwayPath("en", "A9")}/allershausen"]`)).not.toBeNull();
    const sentence = reports([report({ place: place({ kind: "section", text: "zw. Allershausen und Holledau" }) })]);
    expect(whereOf(sentence)[0]).toBe(HOME_COPY.en.roadworks?.["markierungsarbeiten"]);
    expect(all(sentence, ".tile__sub").map((e) => text(e)).at(-1)).toBe(HOME_COPY.en.tiles["tile.reports.germanOnly"]);
  });

  it("a note: coming from or going to a named place; one whose names are road words is left out", () => {
    const from = reports([report({ place: place({ kind: "note", text: "AS Allershausen (aus Richtung München)" }) })]);
    expect(whereOf(from)[0]).toContain("München");
    const to = reports([report({ place: place({ kind: "note", text: "Allershausen (in Richtung Nürnberg) nach A 92" }) })]);
    expect(whereOf(to)[0]).toContain("Nürnberg");
    const words = reports([report({ place: place({ kind: "note", text: "Baustelle (in Richtung Nürnberg)" }) })]);
    expect(whereOf(words)[0] ?? "").not.toContain("Nürnberg");
    expect(words).toContain(HOME_COPY.en.tiles["tile.reports.germanOnly"]);
    // a note whose name or other place is blank is no note
    for (const t of ["AS  (aus Richtung München)", "AS Allershausen (in Richtung  )"]) expect(reports([report({ place: place({ kind: "note", text: t }) })]), t).toContain(HOME_COPY.en.tiles["tile.reports.germanOnly"]);
    const shape = reports([report({ place: place({ kind: "note", text: "ohne Klammer" }) })]);
    expect(shape).toContain(HOME_COPY.en.tiles["tile.reports.germanOnly"]);
  });

  it("German: the publisher's words, each named end linked to its exit page where the answer names one", () => {
    const de = reports([report({ place: place({ kind: "section", text: "AS Allershausen - AD Holledau", exitSlugs: [null, "holledau"] }) })], "de");
    expect(whereOf(de)[0]).toBe("Markierungsarbeiten · AS Allershausen - AD Holledau");
    expect(all(de, ".report__where a").map((a) => a.attrs["href"])).toEqual([`${motorwayPath("de", "A9")}/holledau`]);
    const note = reports([report({ what: "", place: place({ kind: "note", text: "AS Allershausen (aus Richtung München)", exitSlugs: ["allershausen"] }) })], "de");
    expect(whereOf(note)[0]).toBe("AS Allershausen (aus Richtung München)");
    const near = reports([report({ what: null, place: place({ kind: "junction", name: "Freising", metres: 4_100, exitSlugs: ["freising"] }) })], "de");
    expect(all(near, ".report__where a").map((a) => text(a))).toEqual(["Freising"]);
    const at = reports([report({ what: null, place: place({ kind: "junction", name: "Freising", metres: 400 }) })], "de");
    expect(whereOf(at)[0]).toContain("Freising");
    // a named end the words do not hold is not linked; no place and no words, no line
    const odd = reports([report({ place: place({ kind: "note", text: "Allershausen (aus Richtung München)", name: null }), what: null })], "de");
    expect(whereOf(odd)[0]).toContain("Allershausen");
    expect(whereOf(reports([report({ what: null, place: place({}) })], "de"))).toEqual([]);
    // a junction without its distance has no words: its name is not linked into nothing
    expect(whereOf(reports([report({ what: null, place: place({ kind: "junction", name: "AS Freising", metres: null, exitSlugs: ["freising"] }) })], "de"))).toEqual([]);
  });

  it("the kind in the page's words, any other kind as 'other'; the road's shield, or none; since when", () => {
    const h = reports([report({ kind: "fog", road: null, since: "2026-03-29T21:00:00Z", place: place({}) })]);
    expect(txt(h, ".report__kind")).toBe(HOME_COPY.en.tiles["kind.other"]);
    expect(first(h, ".shield--none")).not.toBeNull();
    expect(first(h, ".report__time")).not.toBeNull();
  });

  it("an unknown phrase is left out outside German and said so; the first three rows shown, the rest folded", () => {
    const items = [1, 2, 3, 4].map((n) => report({ rank: n, what: n === 4 ? "Unbekannte Arbeiten" : "Markierungsarbeiten", place: place({}) }));
    const h = reports(items);
    expect(all(h, ".reports").length).toBe(2);
    expect(all(first(h, ".disclosure__body") ?? "", ".report").length).toBe(1);
    expect(h).toContain(HOME_COPY.en.tiles["tile.reports.germanOnly"]);
    expect(renderTile("reports", { reports: ok([FAMILY], { items: [] }) }, ctx())?.outcome).toBe("empty");
  });
});

describe("the places tiles in their edge states", () => {
  const fam = (n: number) => NOW.meta.attribution[n % NOW.meta.attribution.length]?.family ?? FAMILY;
  const count = (sourceFamily: string, sites: number, o: Partial<{ units: number | null; seen: NowSeen; statusOnly: boolean }> = {}) => ({ sourceFamily, sites, units: null, seen: SEEN, statusOnly: false, ...o });

  it("no count is empty; a source without its attribution shows nothing", () => {
    expect(renderTile("charging", { charging: ok([FAMILY], { counts: [] }) }, ctx())?.outcome).toBe("empty");
    const r = renderTile("charging", { charging: ok([FAMILY], { counts: [count("no_such_family", 5)] }) }, ctx());
    expect(r?.outcome).toBe("unavailable");
    expect(r?.html).not.toMatch(/tile__num num">\d/u);
  });

  it("more sources than rows: the rest counted, the stale ones always shown and counted as stuck; a stale lead makes the tile stale", () => {
    const families = [...new Set(NOW.meta.attribution.map((a) => a.family))];
    const n = Math.min(families.length, TILE_SOURCE_ROWS + 2);
    const counts = families.slice(0, n).map((f, i) => count(f, 100 - i, i === n - 1 ? { seen: STALE } : {}));
    const r = renderTile("carparks", { carparks: ok(families.slice(0, n), { counts }) }, ctx());
    if (n > TILE_SOURCE_ROWS) expect(r?.html).toContain("srcrow--stale");
    expect(all(r?.html ?? "", ".srcrow").length).toBe(Math.min(n, TILE_SOURCE_ROWS + 1));
    const lead = renderTile("carparks", { carparks: ok([fam(0)], { counts: [count(fam(0), 7, { seen: STALE, units: 70 })] }) }, ctx());
    expect(lead?.state).toBe("stale");
    expect(lead?.html).toContain(">70<");
  });
});

describe("the lifts, station, punctuality and jams tiles in their edge states", () => {
  const lifts = (total: number, at: string | null) => html("lifts", { lifts: ok([FAMILY], { total, outOfService: 3, unknown: 0, stationsAffected: 2, groups: [] }, { ...SEEN, at }) });

  it("lifts: none counted is empty; no time, no 'as reported' line", () => {
    expect(lifts(0, GENERATED)).toContain('data-outcome="empty"');
    expect(lifts(10, null)).not.toContain(HOME_COPY.en.tiles["tile.lifts.asReported"]?.split("{")[0] ?? "-");
    expect(lifts(10, "2025-03-29T20:00:00Z")).toMatch(/2025/u);
  });

  const station = (o: Record<string, unknown>) => ({ dhid: "de:1", name: "Beispiel Hbf", observed: 10, late: 1, sharePct: 10, skipped: 0, typicalDelayMin: 2, untimed: 0, stopsKnown: 3, withheld: null, slug: null, ...o });
  const stationTile = (stations: Record<string, unknown>[]) => renderTile("station", { station: ok([FAMILY], { windowMinutes: 30, reporting: 1, stations }) } as unknown as NowTiles, ctx());

  it("station: none in the timetable is unavailable; none observed is empty; each row its own state", () => {
    expect(stationTile([station({ stopsKnown: 0 })])?.outcome).toBe("unavailable");
    expect(stationTile([station({ observed: 0 })])?.outcome).toBe("empty");
    const r = stationTile([station({ name: "A", withheld: "untimed", untimed: 4 }), station({ name: "B", withheld: "implausible", typicalDelayMin: -3 }), station({ name: "C", stopsKnown: 0 }), station({ name: "D", observed: 0 }), station({ name: "E", slug: "beispiel-hbf", typicalDelayMin: null })]);
    expect(all(r?.html ?? "", ".station").length).toBe(5);
    expect(all(r?.html ?? "", ".station--none").length).toBe(4);
    expect(first(r?.html ?? "", ".station--unknown")).not.toBeNull();
    expect(first(r?.html ?? "", `a[href="${stationPath("en", "beispiel-hbf")}"]`)).not.toBeNull();
    expect(r?.html).toContain("−3");
    expect(r?.html).toContain("—");
  });

  const punct = structuredClone(NOW.data.tiles?.punctuality) as unknown as { seen: NowSeen; figures: { trips: number | null; lands: Record<string, unknown>[]; cities: Record<string, unknown>[] } };
  const punctTile = (p: unknown, sources?: string[]) => renderTile("punctuality", { punctuality: { ...(p as object), ...(sources === undefined ? {} : { sources }) } } as unknown as NowTiles, ctx());

  it("punctuality: no Land with a share is empty; the update time's age in words; no trip count without one; no cities said so", () => {
    const none = structuredClone(punct);
    none.figures.lands = none.figures.lands.map((l) => ({ ...l, observed: 0 }));
    expect(punctTile(none)?.outcome).toBe("empty");
    const fresh = structuredClone(punct);
    fresh.seen = { ...fresh.seen, ageS: 10 };
    expect(punctTile(fresh)?.html).toContain(HOME_COPY.en.tiles["tile.justNow"]);
    const unknown = structuredClone(punct);
    unknown.seen = { ...unknown.seen, ageS: null };
    unknown.figures.trips = null;
    expect(punctTile(unknown)?.html).toContain(HOME_COPY.en.tiles["tile.never"]);
    const noTime = structuredClone(punct);
    noTime.seen = { ...noTime.seen, at: null };
    expect(punctTile(noTime)?.html).not.toContain("punctuality__live-item\">" + (HOME_COPY.en.tiles["tile.punctuality.updated"] ?? "").split("{")[0]);
    const noCities = structuredClone(punct);
    noCities.figures.cities = [];
    const h = punctTile(noCities)?.html ?? "";
    if (h.includes("punctuality__cities")) expect(h).toContain(HOME_COPY.en.tiles["tile.punctuality.noCities"]);
    const cityLinked = structuredClone(punct);
    cityLinked.figures.cities = [{ ...(punct.figures.lands[0] ?? {}), code: "05315", name: null, slug: "koeln", withheld: null, observed: 5, sharePct: 20 }];
    const linked = punctTile(cityLinked)?.html ?? "";
    if (linked.includes("punctuality__cities")) expect(first(linked, `a[href="${placePath("en", "koeln")}"]`)).not.toBeNull();
  });

  it("punctuality: a city without a slug is named, not linked; without a places source the cities panel is left out", () => {
    const p = structuredClone(punct) as typeof punct & { sources: string[] };
    p.figures.cities = [{ ...(punct.figures.lands[0] ?? {}), code: "05999", name: "Beispielstadt", slug: null, withheld: null, observed: 5, sharePct: 20 }];
    const places = new Set(NOW.meta.attribution.filter((a) => a.domain === "places").map((a) => a.family));
    expect(p.sources.some((f) => places.has(f))).toBe(true);
    const withPlaces = punctTile(p)?.html ?? "";
    const city = first(withPlaces, ".punctuality__city-name");
    expect(city === null ? null : text(city)).toBe("Beispielstadt");
    expect(all(withPlaces, ".punctuality__city-name a")).toEqual([]);
    const without = punctTile(p, p.sources.filter((f) => !places.has(f)))?.html ?? "";
    expect(without).toContain("punctuality__headline");
    expect(first(without, ".punctuality__cities")).toBeNull();
  });

  const jam = (o: Record<string, unknown> = {}) => ({ origin: "autobahn", city: "koeln", distanceM: 1000, roads: ["A3"], where: "A3 · Beispielort -> Musterstadt", direction: null, text: null, queueKm: 2.5, delaySeconds: 600, since: "2026-03-29T21:00:00Z", jamType: null, sourceFamily: FAMILY, alsoSourceFamilies: [], ...o });
  const jamsTile = (figures: Record<string, unknown>, lang: Lang = "en", meta = NOW.meta) => renderTile("jams", { jams: ok([FAMILY], { current: true, radiusKm: 15, rvwd: false, cities: [{ key: "koeln", placeId: "1", count: 1 }], longest: [jam()], ...figures }) } as unknown as NowTiles, ctx(lang, meta));

  it("jams: an answer not current says so; none counted is empty; the heading outside German from the Autobahn subtitle", () => {
    expect(jamsTile({ current: false })?.html).toContain(HOME_COPY.en.tiles["jams.notCurrent"]);
    expect(jamsTile({ cities: [{ key: "koeln", placeId: "1", count: 0 }] })?.outcome).toBe("empty");
    const en = jamsTile({});
    expect(txt(en?.html ?? "", ".report__where")).toContain("Musterstadt");
    const de = jamsTile({}, "de");
    expect(txt(de?.html ?? "", ".report__where")).toBe("A3 · Beispielort -> Musterstadt");
    // no subtitle heading, no queue, a delay under a minute, no road, no time
    const bare = jamsTile({ longest: [jam({ where: "A3", queueKm: null, delaySeconds: 30, roads: [], since: null })] });
    expect(first(bare?.html ?? "", ".report__where")).toBeNull();
    expect(first(bare?.html ?? "", ".shield--none")).not.toBeNull();
    expect(first(bare?.html ?? "", ".report__time")).toBeNull();
  });

  it("jams: a police line under the RVWD condition stands on the German page only; another police line names its heading and is said German only", () => {
    const meta = { ...NOW.meta, notesByFamily: { [FAMILY]: { condition: ["Meldungen der Landesmeldestelle Baden-Württemberg (RVWD)."], purpose: [] } } };
    const police = jam({ origin: "police", direction: "Stuttgart", where: "B10 Stuttgart" });
    expect(all(jamsTile({ longest: [police] }, "en", meta)?.html ?? "", ".report").length).toBe(0);
    expect(all(jamsTile({ longest: [police] }, "de", meta)?.html ?? "", ".report").length).toBe(1);
    // on a third language the condition note is said in the page's words, the publisher names kept
    const fr = jamsTile({ longest: [police] }, "fr", meta)?.html ?? "";
    expect(first(fr, ".credit__note")?.attrs["lang"]).toBe("fr");
    const plain = jamsTile({ longest: [police] }, "en")?.html ?? "";
    expect(txt(plain, ".report__where")).toContain("Stuttgart");
    expect(plain).toContain(HOME_COPY.en.tiles["tile.reports.germanOnly"]);
    // the translation is of the message: one that only says it again is the publisher's words, no automatic translation
    const said = (textTranslation: string, text: string | null = "B10 zwischen A und B") => jamsTile({ longest: [jam({ ...police, text, textTranslation: { language: "en", machine: true, state: "done", text: textTranslation } })] }, "en")?.html ?? "";
    expect(first(said("B10 zwischen A und B"), '.report__where span[lang="de"]')).not.toBeNull();
    expect(said("B10 zwischen A und B")).not.toContain(BLOCKS_COPY.en.entries.translatedNote);
    expect(said("B10 Stuttgart")).toContain(BLOCKS_COPY.en.entries.translatedNote);
    // without a message of its own, the place is what was translated
    expect(first(said("B10 Stuttgart", null), '.report__where span[lang="de"]')).not.toBeNull();
    // at most three rows
    expect(all(jamsTile({ longest: [jam(), jam(), jam(), jam()] })?.html ?? "", ".report").length).toBe(3);
  });
});
