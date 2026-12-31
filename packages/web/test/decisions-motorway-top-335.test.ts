/** The home's most affected motorways: which stand in the list, in what order, with which chips, and what the block says when it has no list. */
import { all } from "@viafrei/design/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { countsOf, fetchMotorwayTopFromApi, motorwayTopRows, renderMotorwayTop, topChips, worstFirst } from "../src/blocks/motorway-top.js";
import type { ApiCache } from "../src/api/cache.js";
import { answer, credit, each, hours, links, words } from "./fixtures/motorway-decisions.js";

type Row = Readonly<Record<string, unknown>>;
const counts = (closures = 0, jams = 0, warnings = 0, roadworks = 0) => ({ closures, jams, warnings, roadworks });
const road = (name: string, c: Row, o: Row = {}): Row => ({ road: name, counts: c, ...o });
const read = (data: unknown, o: { readonly stale?: boolean; readonly old?: boolean; readonly unknown?: boolean } = {}): BlockRead =>
  answer(data, ["autobahn"], { stale: o.stale ?? false, meta: { freshness: o.unknown === true ? [] : [{ family: "autobahn", dataAsOf: hours(-1), stale: o.old ?? false }, { family: "other", dataAsOf: hours(0) }] } });
const block = (data: unknown, o: Parameters<typeof read>[1] = {}) => renderMotorwayTop("de", read(data, o));

describe("the order of the motorways", () => {
  const r = (name: string, c: ReturnType<typeof counts> | null, worstDelayS: number | null = null) => ({ road: name, counts: c, worstDelayS });
  it.each([
    ["closures and jams together", r("A9", counts(1, 2)), r("A1", counts(2, 0))],
    ["then the longest delay", r("A9", counts(1, 0), 60), r("A1", counts(0, 1))],
    ["a delay of nothing is as one not stated", r("A9", counts(1, 0, 2)), r("A1", counts(1, 0, 1), 0)],
    ["and the other way round", r("A9", counts(1, 0, 2), 0), r("A1", counts(1, 0, 1))],
    ["then the warnings", r("A9", counts(1, 0, 2)), r("A1", counts(1, 0, 1, 9))],
    ["then the roadworks", r("A9", counts(1, 0, 0, 2)), r("A1", counts(1, 0, 0, 1))],
    ["then the road's number", r("A9", counts(1)), r("A10", counts(1))],
    ["one without counts last, even after one with none", r("A9", counts()), r("A1", null)],
  ])("%s", (_, a, b) => {
    expect([b, a].sort(worstFirst)).toEqual([a, b]);
    expect([a, b].sort(worstFirst)).toEqual([a, b]);
  });
});

describe("the rows an answer holds", () => {
  it("those with a road and all four counts; a delay and the ends only where they are stated", () => {
    const rows = motorwayTopRows([road("A1", counts(1), { worstDelayS: 0, ends: { from: "X", to: "Y" } }), road("A2", counts(), { worstDelayS: -1, ends: { from: "X", to: "" } }), road("A3", counts(), { worstDelayS: "9", ends: { from: "", to: "Y" } }), road("A4", { closures: 1 }), { road: 5, counts: counts() }, null]);
    expect(rows).toEqual([
      { road: "A1", counts: counts(1), worstDelayS: 0, ends: { from: "X", to: "Y" } },
      { road: "A2", counts: counts(), worstDelayS: null, ends: null },
      { road: "A3", counts: counts(), worstDelayS: null, ends: null },
    ]);
    expect([motorwayTopRows([]), motorwayTopRows([{ road: "A1" }]), motorwayTopRows({})]).toEqual([null, null, null]);
  });
  it("a count that is missing or none leaves the whole row out", () => {
    for (const k of ["closures", "jams", "warnings", "roadworks"]) expect(countsOf({ ...counts(), [k]: -1 })).toBeNull();
    expect(countsOf(null)).toBeNull();
  });
});

it("the chips: what is counted, and with the jams the longest delay from a minute on", () => {
  const chips = (c: ReturnType<typeof counts>, delay: number | null): string[] => each(topChips("de", c, delay), "span");
  expect(chips(counts(1, 2, 3, 4), 90)).toEqual(["1 Sperrung", "2 Staus +2 min", "3 Warnmeldungen", "4 Baustellen"]);
  expect([chips(counts(0, 1), 60), chips(counts(0, 1), 59), chips(counts(0, 1), null), chips(counts(), 90)]).toEqual([["1 Stau +1 min"], ["1 Stau"], ["1 Stau"], []]);
});

describe("the block", () => {
  const LINK = "Alle 1";
  it("the five worst of those with a closure or a jam, each a link with its ends", () => {
    const data = [road("A1", counts(0, 0, 9)), ...[2, 3, 4, 5, 6, 7].map((n) => road(`A${String(n)}`, counts(0, n), n === 7 ? { ends: { from: "X", to: "Y" } } : {}))];
    const b = block(data);
    expect(b.state).toBe("ok");
    expect(each(b.html, "li")).toEqual(["A7 X – Y 7 Staus", "A6 6 Staus", "A5 5 Staus", "A4 4 Staus", "A3 3 Staus"]);
    expect(links(b.html)[0]).toBe("A7 X – Y 7 Staus -> /de/autobahn/a7");
    expect(words(b.html)).toContain("die meisten zuerst (Stand 11:00)");
    expect(b.html).toContain("motorway__foot");
  });
  it.each<[string, ReturnType<typeof block>, string, string]>([
    ["nothing on any of them", block([road("A1", counts(0, 0, 1, 1))]), "empty", "keiner Autobahn eine Sperrung oder einen Stau (Stand 11:00)"],
    ["no answer", renderMotorwayTop("de", null), "error", "Die Live-Zahlen sind gerade nicht lesbar"],
    ["an answer without counts", block([{ road: "A1" }]), "unavailable", "Die Live-Zahlen sind gerade nicht lesbar"],
    ["an answer that says no time", block([road("A1", counts(1))], { unknown: true }), "unavailable", "Die Live-Zahlen sind gerade nicht lesbar"],
    ["a kept copy past its life: no figures", block([road("A1", counts(1))], { stale: true }), "stale", "Stand der Zahlen 11:00 – nicht aktuell"],
    ["a source past its cadence: no figures", block([road("A1", counts(1))], { old: true }), "stale", "Stand der Zahlen 11:00 – nicht aktuell"],
  ])("%s", (_, b, state, said) => {
    expect(b.state).toBe(state);
    expect(words(b.html)).toContain(said);
    // the way to every motorway stands in every state, a list in none of these
    expect(words(b.html)).toContain(LINK);
    expect(all(b.html, "li")).toEqual([]);
  });
  describe("the sources it names in view", () => {
    const by = (family: string, licence: string): ReturnType<typeof credit> => ({ ...credit(family), licence });
    const marks = (rows: readonly Row[], own = "GeoNutzV"): string[] => {
      const r = answer(rows, [by("autobahn", own), by("works", "GeoNutzV"), by("osm", "ODbL 1.0")].filter((a) => a.licence !== ""), { meta: { freshness: [{ family: "autobahn", dataAsOf: hours(-1), stale: false }] } });
      return [...renderMotorwayTop("de", r).html.matchAll(/<p(?: data-(\w+))? class="credit/gu)].map((m) => m[1] ?? "shown");
    };
    it("a delay by the one source that states any, the counts by all of them, a list of none by nobody", () => {
      expect(marks([road("A1", counts(0, 1), { worstDelayS: 60 })])).toEqual(["shown", "made", "made"]);
      expect(marks([road("A1", counts(0, 1), { worstDelayS: 59 })])).toEqual(["made", "made", "made"]);
      expect(marks([road("A1", counts(1), { worstDelayS: 600 })])).toEqual(["made", "made", "made"]);
      expect(marks([road("A1", counts(0, 0, 1))])).toEqual(["overview", "overview", "overview"]);
      expect(marks([road("A1", counts(0, 1), { worstDelayS: 60 })], ""), "its line is missing: it may be any").toEqual(["unsaid", "unsaid"]);
    });
  });
  describe("on a phone that shows three rows", () => {
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.resetModules();
    });
    it("the others stand behind a line of their own", async () => {
      vi.stubEnv("WEB_FOLD_CARD_ROWS_PHONE", "3");
      vi.resetModules();
      const { renderMotorwayTop: onPhone } = await import("../src/blocks/motorway-top.js");
      const html = onPhone("de", read([1, 2, 3, 4].map((n) => road(`A${String(n)}`, counts(n))))).html;
      expect(each(html, "summary")[0]).toBe("alle 4 anzeigen");
    });
  });
  it("is written from the site's own read of the motorways", async () => {
    const r = read([road("A1", counts(1))]);
    const cache = { get: (path: string) => Promise.resolve(path === "/v1/motorways" ? { state: "fresh", ageMs: 0, envelope: { data: r.data, meta: r.meta } } : { state: "error" }) } as unknown as ApiCache;
    expect((await fetchMotorwayTopFromApi("de", cache)).state).toBe("ok");
  });
});
