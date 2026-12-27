/** What the home's tiles decide (`src/home/tiles`), apart from the markup. Every row is SYNTHETIC. */
import { describe, expect, it } from "vitest";
import type { NowArea, NowJam, NowMainStation, NowSourceCount, NowTiles } from "../src/home/germany-now.js";
import type { NowSeen } from "../src/shared/answer-meta.js";
import { cheapestNames, shownGrades, windowSecondsOf, type FuelNational, type FuelNationalGrade } from "../src/home/tiles/fuel-national.js";
import { shownJams } from "../src/home/tiles/jam-row.js";
import { rankedCities } from "../src/home/tiles/jams.js";
import { judgePart } from "../src/home/tiles/part.js";
import type { RenderContext } from "../src/shared/render-context.js";
import { rankSources } from "../src/home/tiles/places.js";
import { barScale, rankedLands, silentLands, withheldLands } from "../src/home/tiles/punctuality-lands.js";
import { isName, sectionOf } from "../src/home/tiles/report-ends.js";
import { CITY_JAM_ROWS, PUNCTUALITY_BAR_MIN, TILE_SOURCE_ROWS } from "../src/home/tiles/rules.js";
import { stationsShown } from "../src/home/tiles/station.js";

const SEEN: NowSeen = { at: "2026-03-30T10:00:00Z", ageS: 60, staleAfterS: 900, stale: false };
const STALE: NowSeen = { ...SEEN, ageS: 5_000, stale: true };
const RVWD = "RVWD";
const context = (lang: RenderContext["lang"], heldS = 0): RenderContext =>
  ({ lang, heldS, meta: { attribution: [{ family: "reg" }], notes: { condition: [], purpose: [] }, notesByFamily: { bound: { condition: [RVWD], purpose: [] }, reg: { condition: [], purpose: [] } } } }) as unknown as RenderContext;

describe("whether a part shows anything", () => {
  type Lifts = NonNullable<NowTiles["lifts"]>;
  const part = (o: object): Lifts => ({ outcome: "ok", cadenceSeconds: 60, seen: SEEN, sources: ["reg"], missingSources: [], figures: { total: 1 }, ...o }) as unknown as Lifts;

  it("one that is ok, with figures and every credit line; its age grows by the time held", () => {
    const got = judgePart(context("en", 1_000), part({}));
    expect(got).toMatchObject({ shows: true, seen: { ageS: 1_060, stale: true }, credits: [{ family: "reg" }] });
  });

  it("else why not: no part, no figures, its own outcome, or a source without a credit line", () => {
    const of = (p: Lifts | undefined) => {
      const got = judgePart(context("en"), p);
      return got.shows ? "shows" : `${got.outcome}${got.uncredited ? " uncredited" : ""}`;
    };
    expect([of(undefined), of(part({ figures: undefined })), of(part({ outcome: "withheld" })), of(part({ sources: ["reg", "other"] }))]).toEqual(["unavailable", "unavailable", "withheld", "unavailable uncredited"]);
  });
});

describe("the sources of a places tile", () => {
  const source = (sourceFamily: string, sites: number, o: Partial<NowSourceCount> = {}): NowSourceCount => ({ sourceFamily, sites, units: null, seen: SEEN, statusOnly: false, ...o });

  it("none has no lead; units count before sites; equal ones stand by name", () => {
    expect(rankSources([], 0)).toBeNull();
    expect(rankSources([source("b", 5), source("a", 5), source("c", 1, { units: 9 })], 0)?.shown.map((e) => e.sourceFamily)).toEqual(["c", "a", "b"]);
  });

  it("past the first rows only the stale ones are shown, the rest counted", () => {
    const many = Array.from({ length: TILE_SOURCE_ROWS + 2 }, (_, i) => source(`s${String(i)}`, 100 - i));
    const last = source("z", 1, { seen: STALE });
    expect(rankSources([...many, last], 0)).toMatchObject({ total: TILE_SOURCE_ROWS + 3, hidden: 2, stuck: 1, stale: false });
    expect(rankSources([...many, last], 0)?.shown.at(-1)?.sourceFamily).toBe("z");
  });

  it("the tile is stale with its lead, or with more than half of its sources", () => {
    const fresh = source("a", 9);
    const old = (name: string) => source(name, 1, { seen: STALE });
    expect([[source("a", 9, { seen: STALE }), source("b", 1), source("c", 1)], [fresh, old("b")], [fresh, old("b"), old("c")]].map((x) => rankSources(x, 0)?.stale)).toEqual([true, false, true]);
  });
});

describe("the Länder and the stations", () => {
  const land = (code: string, observed: number, o: Partial<NowArea> = {}): NowArea => ({ code, observed, sharePct: 2, withheld: null, ...o }) as NowArea;
  const lands = [land("02", 5), land("01", 5), land("05", 90), land("03", 0), land("04", 7, { withheld: "untimed" })];

  it("each Land is ranked, withheld or silent; the most trips lead, equal ones by code", () => {
    expect([rankedLands(lands), withheldLands(lands), silentLands(lands)].map((x) => x.map((l) => l.code))).toEqual([["05", "01", "02"], ["04"], ["03"]]);
  });

  it("small shares do not fill the bar", () => {
    expect([barScale(lands), barScale([land("01", 1, { sharePct: 40 })])]).toEqual([PUNCTUALITY_BAR_MIN, 40]);
  });

  it("stations: none known to the timetable, no trip at any, or rows", () => {
    const station = (stopsKnown: number, observed: number, untimed = 0): NowMainStation => ({ stopsKnown, observed, untimed }) as NowMainStation;
    expect([[station(0, 0)], [], [station(3, 0), station(0, 0)], [station(3, 0, 1)], [station(3, 4)]].map(stationsShown)).toEqual(["unknown", "none", "none", "rows", "rows"]);
  });
});

describe("the jams", () => {
  const jam = (where: string, sourceFamily: string, origin: NowJam["origin"] = "police"): NowJam => ({ where, origin, sourceFamily }) as NowJam;
  const jams = [jam("1", "bound"), jam("2", "reg"), jam("3", "bound", "autobahn"), jam("4", "reg"), jam("5", "reg")];

  it("a police line under a condition stands on the German page only, and leaves its place to the next", () => {
    expect((["de", "tr"] as const).map((lang) => shownJams(context(lang), jams).map((j) => j.where).join(""))).toEqual(["123", "234"]);
    expect(shownJams(context("de"), jams)).toHaveLength(CITY_JAM_ROWS);
  });

  it("the cities with the most jams first, equal ones as the answer has them", () => {
    const city = (key: string, count: number) => ({ key, placeId: null, count });
    expect(rankedCities([city("a", 1), city("b", 3), city("c", 1)]).map((x) => x.key)).toEqual(["b", "a", "c"]);
  });
});

describe("the national fuel prices", () => {
  const grade = (name: string): FuelNationalGrade => ({ grade: name, observedFrom: "2026-03-30T09:20:00Z", observedTo: "2026-03-30T10:00:00Z" }) as FuelNationalGrade;
  const national = (windowSeconds: number | null): FuelNational => ({ grades: ["diesel", "lpg", "e5"].map(grade), windowSeconds }) as unknown as FuelNational;

  it("the board's grades in its order; the window the answer's, else the span observed", () => {
    expect(shownGrades(national(null)).map((g) => g.grade)).toEqual(["e5", "diesel"]);
    expect([1_800, null].map((w) => windowSecondsOf(national(w), grade("e5")))).toEqual([1_800, 2_400]);
  });

  it("the station by its brand, else its name, and its town, else its city; a blank word is none", () => {
    const at = (o: object) => cheapestNames({ brand: null, name: null, town: null, city: null, ...o } as FuelNationalGrade["cheapest"]).join(", ");
    expect([at({ brand: "B", name: "N", town: { name: "T" }, city: "C" }), at({ brand: " ", name: "N", city: "C" }), at({})]).toEqual(["B, T", "N, C", ""]);
  });
});

describe("the words of a report's place", () => {
  it("a name is no message about the road, and a section has two names or none", () => {
    expect(["Weimar", "Stau", "bis Weimar", " "].map(isName)).toEqual([true, false, false, false]);
    expect(sectionOf("AS Weimar - AK Nord")?.map((e) => e.name)).toHaveLength(2);
    expect(sectionOf("AS Weimar - Baustelle")).toBeNull();
  });
});
