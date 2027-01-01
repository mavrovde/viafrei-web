/** #335: what the station's cards decide, apart from how they print it. */
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { boardFilterOf, NO_FILTER } from "../src/features/station/board-filter.js";
import type { BoardMoreAsk } from "../src/features/station/board-more.js";
import { sideViewOf, stepViewOf } from "../src/features/station/board-view.js";
import { liftListsOf, type LiftRow, liftRowsOf, translatedTexts } from "../src/features/station/lift-view.js";
import { sectionsOf } from "../src/features/station/sections.js";
import { sourcesCard, staticSources } from "../src/features/station/sources.js";
import { type NearbyStop, stopFamilies } from "../src/features/station/stops.js";
import { isTravelMode, TRAVEL_MODES } from "../src/features/station/travel-mode.js";
import type { Lang } from "../src/site/pages.js";
import { snapshotOf } from "./api-mock.js";

const translated = (text: string) => ({ language: "en", state: "done", text, machine: true, leftOut: false, terms: [] });
const lift = { id: "1", kind: "elevator", state: "inactive", position: "zu Gleis 4/5", equipmentNo: "77", stateExplanation: "Defekt", sourceFamily: "db_fasta" };
/** A unit alone in its answer. */
const liftRowOf = (lang: Lang, x: Record<string, unknown>): LiftRow => liftRowsOf(lang, [x])[0]!;

describe("the lifts", () => {
  it("a unit is placed by the publisher's words, by their translation, else by its tracks, else by its number", () => {
    expect(liftRowOf("de", lift)).toEqual({ kind: "elevator", state: "inactive", place: { text: "zu Gleis 4/5" }, reason: { text: "Defekt" } });
    expect(liftRowOf("en", { ...lift, positionTranslation: translated("to track 4/5") }).place).toMatchObject({ foreign: { original: "zu Gleis 4/5" } });
    expect(liftRowOf("en", lift)).toMatchObject({ place: { text: expect.stringContaining("4/5") as string }, reason: null });
    expect(liftRowOf("en", { ...lift, nameShared: true }).place).toMatchObject({ text: expect.stringContaining("77") as string });
    expect(liftRowOf("en", { ...lift, position: null, equipmentNo: null }).place).toBeNull();
  });

  it("a unit whose source asks that its description is not shown is told by its label, in no language by its words or its tracks", () => {
    const hidden = { ...lift, descriptionShown: false, label: "011-51", positionTranslation: translated("to track 4/5"), place: "zu Gleis 4/5", placeTranslation: translated("to track 4/5") };
    expect(liftRowOf("de", hidden).place).toEqual({ text: "Anlage Nr. 011-51" });
    expect(liftRowOf("en", hidden).place).toEqual({ text: "unit no. 011-51" });
    expect(liftRowOf("de", { ...hidden, label: null }).place).toEqual({ text: "Anlage Nr. 77" });
    expect(liftRowOf("de", { ...hidden, label: null, equipmentNo: null }).place).toBeNull();
    // the source is not named anywhere: one that says nothing of its descriptions shows them
    expect(liftRowOf("de", { ...lift, sourceFamily: "kvb_aufzugsstoerung", descriptionShown: true, label: null }).place).toEqual({ text: "zu Gleis 4/5" });
  });

  it("a unit is told by its place without its kind and number, where the answer states it; the older one by its whole position", () => {
    const told = { ...lift, position: "Aufzug 04 zu Gleis 2", positionTranslation: translated("Lift 04 to track 2"), place: "zu Gleis 2", placeTranslation: translated("to track 2") };
    expect(liftRowOf("de", told).place).toEqual({ text: "zu Gleis 2" });
    expect(liftRowOf("en", told).place).toMatchObject({ foreign: { original: "zu Gleis 2", translation: { text: "to track 2" } } });
    expect(liftRowOf("de", { ...lift, position: "Aufzug 04 zu Gleis 2" }).place).toEqual({ text: "Aufzug 04 zu Gleis 2" });
    // a position that says nothing beside the kind and the number: the number is the name
    expect(liftRowOf("de", { ...told, position: "Aufzug 04", place: null }).place).toEqual({ text: "Anlage Nr. 77" });
  });

  it("two lifts to one platform are told by their whole positions, or their numbers, never by one and the same name", () => {
    const to = (n: number, o: Record<string, unknown> = {}) => ({ ...lift, equipmentNo: `10${String(n)}`, position: `Aufzug ${String(n)} zu Bahnsteig 1/2`, positionTranslation: translated(`Lift ${String(n)} to platform 1/2`), place: "zu Bahnsteig 1/2", placeTranslation: translated("to platform 1/2"), ...o });
    const said = (lang: Lang, ...rows: Record<string, unknown>[]) => liftRowsOf(lang, rows).map(({ place: w }) => (w === null ? null : "text" in w ? w.text : w.foreign.translation?.text));
    expect(said("de", to(1), to(2))).toEqual(["Aufzug 1 zu Bahnsteig 1/2", "Aufzug 2 zu Bahnsteig 1/2"]);
    expect(said("en", to(1), to(2))).toEqual(["Lift 1 to platform 1/2", "Lift 2 to platform 1/2"]);
    // one elsewhere, and an escalator to the same platform, keep their places
    expect(said("de", to(1), to(3, { place: "zu Gleis 9" }), to(2, { kind: "escalator" }))).toEqual(["zu Bahnsteig 1/2", "zu Gleis 9", "zu Bahnsteig 1/2"]);
    // positions alike as well, or not told in the page's language: their numbers; without numbers what there is
    const alike = { position: "zu Bahnsteig 1/2" };
    expect(said("de", to(1, alike), to(2, alike))).toEqual(["Anlage Nr. 101", "Anlage Nr. 102"]);
    const untold = { place: "zu Gleis 1", placeTranslation: null, positionTranslation: null };
    expect(said("fr", to(1, { ...untold, position: "Aufzug 1 zu Gleis 1" }), to(2, { ...untold, position: "Aufzug 2 zu Gleis 1" }))).toEqual(["101", "102"].map((n) => fill(BLOCKS_COPY.fr.station.live.liftNumber, { n })));
    const bare = { position: null, equipmentNo: null };
    expect(said("de", to(1, bare), to(2, bare))).toEqual(["zu Bahnsteig 1/2", "zu Bahnsteig 1/2"]);
  });

  it("a place two units have names neither, unless there is no number to tell them by", () => {
    expect(liftRowOf("de", { ...lift, nameShared: true }).place).toEqual({ text: "Anlage Nr. 77" });
    expect(liftRowOf("de", { ...lift, nameShared: true, equipmentNo: null }).place).toEqual({ text: "zu Gleis 4/5" });
  });

  it("a unit of an unknown state stands open and is not counted out; a reason stands only beside one out of service", () => {
    const of = (state: string): LiftRow => liftRowOf("de", { ...lift, state });
    expect(of("active").reason).toBeNull();
    const l = liftListsOf(["active", "inactive", "neu"].map(of));
    expect([l.open.map((x) => x.state), l.working.length, l.out]).toEqual([["inactive", "unknown"], 1, 1]);
    const all = liftListsOf(["active", "active", "active", "active"].map(of));
    expect([all.open.length, all.working.length, all.out]).toEqual([3, 1, 0]);
  });

  it("a text printed translated in two rows is owed its note once", () => {
    const row = liftRowOf("en", { ...lift, positionTranslation: translated("to track 4/5"), stateExplanationTranslation: translated("defective") });
    expect(translatedTexts([row, row]).map((t) => t.original)).toEqual(["zu Gleis 4/5", "Defekt"]);
  });
});

const answer = snapshotOf<{ data: Record<string, unknown> & { departures: Record<string, unknown>[] }; meta: BlockRead["meta"] }>("listStationDepartures")!;
const row = (minute: number) => ({ ...answer.data.departures[0]!, plannedAt: `2026-12-01T10:${String(minute).padStart(2, "0")}:00Z`, destination: "Bonn", origin: "Aachen" });
const read = (minutes: readonly number[], window: Record<string, unknown>): BlockRead => ({ data: { ...answer.data, departures: minutes.map(row), window }, meta: { ...answer.meta, notesByFamily: {} }, heldMs: 0, stale: false }) as unknown as BlockRead;

describe("the board", () => {
  it("a failed read is no board; the arrivals say where they come from", () => {
    expect(sideViewOf("dep", null, NO_FILTER)).toBeNull();
    expect(sideViewOf("arr", read([1], {}), NO_FILTER)?.departures.map((d) => d.destination)).toEqual(["Aachen"]);
    expect(sideViewOf("dep", read([1], {}), NO_FILTER)?.departures.map((d) => d.destination)).toEqual(["Bonn"]);
  });

  it("counts the rows folded, and the window's rest with the place a step reads on from", () => {
    const window = { from: "2026-12-01T10:00:00Z", until: "2026-12-01T11:00:00Z", matched: 20 };
    const v = sideViewOf("dep", read([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 11], window), NO_FILTER);
    expect(v).toMatchObject({ folded: 2, minutes: 60, kept: null, rest: { n: 8, from: { after: "2026-12-01T10:11:00Z", skip: 2, until: "2026-12-01T11:00:00Z" } } });
    expect(sideViewOf("dep", read([1], { matched: 5 }), NO_FILTER)?.rest).toEqual({ n: 4, from: null });
  });

  it("counts what a choice keeps only when the answer states its choices", () => {
    const choices = { total: 38, issues: 0, stepFree: null, travel: [], places: [], destinations: [], names: [], dropped: null };
    const bus = boardFilterOf(new URLSearchParams("mode=bus"));
    expect(sideViewOf("dep", read([1], { matched: 12, choices }), bus)?.kept).toEqual({ n: 12, total: 38 });
    expect(sideViewOf("dep", read([1], { matched: 12 }), bus)?.kept).toBeNull();
    expect(sideViewOf("arr", read([1], { matched: 12, choices }), boardFilterOf(new URLSearchParams("to=Bonn")))?.kept).toBeNull();
  });

  it("a step leaves out the rows shown before and those past the window, and ends where the window does", () => {
    const ask: BoardMoreAsk = { lang: "de", station: "koeln-hbf", filter: NO_FILTER, after: "2026-12-01T10:05:00Z", skip: 1, until: "2026-12-01T10:30:00Z", steps: 1 };
    const more = stepViewOf(ask, read([5, 5, 8], { matched: 9 }).data);
    expect([more?.departures.length, more?.rest, more?.next]).toEqual([2, 6, { after: "2026-12-01T10:08:00Z", skip: 1 }]);
    const past = stepViewOf(ask, read([5, 8, 31], { matched: 9 }).data);
    expect([past?.departures.length, past?.next]).toEqual([1, null]);
    expect(stepViewOf(ask, null)).toBeNull();
  });
});

describe("the travel modes", () => {
  it("are the seven a board is filtered by, the replacement buses one of them", () => {
    expect(TRAVEL_MODES).toEqual(["long", "regional", "sbahn", "subway", "tram", "bus", "sev"]);
    expect([isTravelMode("sev"), isTravelMode("plane")]).toEqual([true, false]);
  });
});

describe("the sources card", () => {
  const credit = (family: string) => ({ ...answer.meta.attribution[0]!, family, text: `Quelle ${family}` });
  const page = (...families: string[]): BlockRead => ({ ...read([], {}), meta: { ...answer.meta, notesByFamily: {}, attribution: families.map(credit) } }) as unknown as BlockRead;

  it("credits the register and the platforms' inventory, not the sources of the other parts", () => {
    const s = sectionsOf({ sections: [{ id: "header", sources: ["db_stada"], header: { name: "Dom" } }, { id: "platforms", sources: ["db_platforms"] }, { id: "lifts", sources: ["db_fasta"] }] });
    if (s === null) throw new Error("no sections");
    const html = sourcesCard("de", [page("db_stada", "db_platforms", "db_fasta")], null, staticSources(s, "", null));
    expect([html.includes("Quelle db_stada"), html.includes("Quelle db_platforms"), html.includes("Quelle db_fasta")]).toEqual([true, true, false]);
  });

  it("never credits the fuel prices: they come in a fragment of their own, with their credit", () => {
    const html = sourcesCard("de", [page("tankerkoenig", "db_stada")]);
    expect([html.includes("Quelle db_stada"), html.includes("tankerkoenig")]).toEqual([true, false]);
  });
});

describe("the stops nearby", () => {
  const stop = (alerts: NearbyStop["alerts"]): NearbyStop => ({ letter: "A", name: "Dom", key: null, metres: 90, point: null, raw: ["a", "b", "c", "d"].map((f) => ({ sourceFamily: f })), lines: [], alerts });

  it("are credited by the departures shown; with an alert, which names no source, by the whole answer", () => {
    expect(stopFamilies([stop([])], 3).filter((f) => f !== undefined)).toEqual(["a", "b", "c"]);
    expect(stopFamilies([stop([]), stop([{ header: "Baustelle", until: null, translation: null }])], 3)).toEqual([]);
  });
});
