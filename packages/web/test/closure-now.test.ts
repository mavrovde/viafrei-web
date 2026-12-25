/**
 * A closure that begins or ends while its answer is kept: every list, lamp, count and heading asks one rule (`rowNow`),
 * whether the closure is told as a whole or in phases. All rows are SYNTHETIC.
 */
import { describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { readAt, type BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { rowNow, lampedNow, type Situation } from "../src/blocks/entry.js";
import { renderMotorwayPage } from "../src/blocks/motorway-page.js";
import { renderNewsTraffic } from "../src/blocks/news-traffic.js";
import { placeFirstHtml, renderPlaceCards, roadsSummary, type PlaceCardReads } from "../src/blocks/place-cards.js";
import { roadMark } from "../src/blocks/place-map.js";
import { landCountsOf, longClosures, roadsOf, stateFirstHtml, type StateReads } from "../src/blocks/state-page.js";
import { metaOf } from "../src/home/germany-now.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { exampleOf, snapshotOf } from "./api-mock.js";

type Row = Record<string, unknown>;
const READ = "2026-12-25T05:55:00Z", START = "2026-12-25T06:00:00Z", NOW = new Date("2026-12-25T06:04:00Z"), BEFORE = new Date("2026-12-25T05:59:00Z");
const PLAN = { from: START, until: "2026-12-28T05:00:00Z" };
const base = { ...exampleOf<{ data: Situation }>("getRoadSituation").data, kind: "closure", blocked: true, closureScope: "carriageway", autobahnList: "closure", sourceFamily: "autobahn", road: "A7", location: { lat: 50.1, lon: 8.6 }, position: { junctionFrom: "AS Alpha", junctionTo: "AS Beta" }, directionText: "Beta", delayMin: null, wordsPhase: undefined, alsoFrom: undefined };
const row = (o: Row = {}): Situation => ({ ...base, id: "autobahn:x1", validity: PLAN, ...o }) as unknown as Situation;
const readOf = (op: string, data: Row, now = NOW): BlockRead => {
  const s = snapshotOf<{ data: Row; meta: BlockRead["meta"] }>(op)!;
  return { data: { ...s.data, ...data }, meta: { ...s.meta, generatedAt: READ, asOf: READ, notesByFamily: {}, freshness: [] }, heldMs: now.getTime() - Date.parse(READ), stale: false };
};
const WIDE = { jams: 0, warnings: 0, closures: 0, roadworks: 0 };
/** A recorded traffic message's id is `datex:<source>:<publicationId>`; the road's status names the same message by its family and marker, and its publicationId. */
const RECORDED = String(snapshotOf<{ data: { situations: { id: string }[] } }>("getMotorwayConditions")!.data.situations.find((x) => x.id.startsWith("datex:"))!.id);
const PUBLICATION = RECORDED.slice(RECORDED.lastIndexOf(":") + 1);
const item = (o: Row = {}): Row => ({ status: "planned", term: "closure", id: "bab_messages:AS Alpha", publicationId: PUBLICATION, sourceFamily: "bab_messages", title: "A7 | AS Alpha - AS Beta", subtitle: "Alpha -> Beta", from: START, to: PLAN.until, windowStarts: [], windowEnds: [], lat: 50.1, lon: 8.6, ...o });
const own = (o: Row = {}): Situation => row({ id: RECORDED, sourceFamily: "bab_messages", autobahnList: undefined, ...o });
function motorway(situations: Situation[], items: Row[], now: Date, o: Row = {}): string {
  const cond = readOf("getMotorwayConditions", { lamp: "green", lampReason: null, lampReasons: [], sight: [], situations, roadWide: WIDE, roadStatus: { windowEnd: "2027-01-08T00:00:00Z", items }, timeline: null, ...o }, now);
  const a = renderMotorwayPage("de", "A7", { cond, list: null, timeline: null, crossings: null, weather: null, roadWeather: null, places: null } as unknown as Parameters<typeof renderMotorwayPage>[2], undefined, now);
  if (a.kind !== "page") throw new Error(a.kind);
  return a.html;
}
const card = (html: string, id: string): string => text(first(html, `#${id}`)!);

describe("a planned closure whose start is reached while the answer is kept", () => {
  it("before its start it is a plan under a green lamp", () => {
    const html = motorway([], [item()], BEFORE);
    expect(html).toMatch(/ampel--green/u);
    expect(all(html, "#mwk-planned li")).toHaveLength(1);
    expect(all(html, "#mwk-closures li")).toHaveLength(0);
  });
  it.each([["without a row of its own", []], ["with its row", [own()]], ["with its row under another source's", [own({ sourceFamily: "autobahn", alsoFrom: ["bab_messages"] })]]] as const)("%s: no plan any more, listed once as in force, counted, the lamp red", (_, rows) => {
    const html = motorway([...rows], [item(), item({ id: "later", from: "2026-12-30T06:00:00Z", to: null })], NOW);
    expect(html).toMatch(/ampel--red/u);
    expect(html).not.toMatch(/ampel--green/u);
    expect(all(html, "#mwk-planned li")).toHaveLength(1);
    expect(card(html, "mwk-planned")).not.toContain(BLOCKS_COPY.de.entries.when.running);
    expect(all(html, "#mwk-closures li")).toHaveLength(1);
    expect(card(html, "mwk-closures")).toContain(BLOCKS_COPY.de.entries.when.running);
    if (rows.length === 0) expect(text(first(html, "#road-status")!)).toContain("1 Sperrung");
  });
  it("another message is not its row", () => {
    for (const o of [{ id: `${RECORDED}x` }, { id: `other:${PUBLICATION}` }, { sourceFamily: "town_a" }]) expect(all(motorway([own(o)], [item()], NOW), "#mwk-closures li"), JSON.stringify(o)).toHaveLength(2);
    for (const publicationId of [null, ""]) expect(all(motorway([own()], [item({ publicationId })], NOW), "#mwk-closures li")).toHaveLength(2);
  });
  it("what is planned for another reason stays a plan and is never said to be in force: works, a source of plans alone, night works between two windows", () => {
    const old = "2026-12-01T00:00:00Z";
    const night = { from: old, windowStarts: ["2026-12-25T09:00:00Z", "2026-12-26T09:00:00Z"], windowEnds: ["2026-12-25T10:00:00Z", "2026-12-26T10:00:00Z"] };
    for (const o of [{ term: "roadworks" }, { term: "roadworks", ...night }, { term: "restriction" }, { from: old }, { from: READ }, night]) {
      const html = motorway([], [item(o)], NOW);
      const said = JSON.stringify(o);
      expect(html, said).toMatch(/ampel--green/u);
      expect(all(html, "#mwk-planned li"), said).toHaveLength(1);
      expect(all(html, "#mwk-closures li"), said).toHaveLength(0);
      expect(card(html, "mwk-planned"), said).not.toContain(BLOCKS_COPY.de.entries.when.running);
    }
    expect(card(motorway([], [item(night)], NOW), "mwk-planned")).toContain("10:00");
  });
  it("night works whose window has opened since the read are closed for that window", () => {
    const night = (end: string): string => motorway([], [item({ from: "2026-12-01T00:00:00Z", windowStarts: [START, "2026-12-26T06:00:00Z"], windowEnds: [end, "2026-12-26T09:00:00Z"] })], NOW);
    expect(night("2026-12-25T09:00:00Z")).toMatch(/ampel--red/u);
    expect(card(night("2026-12-25T09:00:00Z"), "mwk-closures")).toMatch(/07:00.*10:00.*läuft jetzt/u);
    expect(night(NOW.toISOString())).toMatch(/ampel--green/u);
  });
  it("one over already is no closure in force; a start not stated decides nothing", () => {
    for (const o of [{ to: NOW.toISOString() }, { from: null }, { wordsPhase: { from: null, until: PLAN.until, state: "not_begun" } }, { status: "closed" }]) {
      expect(motorway([], [item(o)], NOW), JSON.stringify(o)).toMatch(/ampel--green/u);
      expect(all(motorway([], [item(o)], NOW), "#mwk-closures li"), JSON.stringify(o)).toHaveLength(0);
    }
  });
  it("a phase of a plan that has begun moves it too", () => {
    const html = motorway([], [item({ from: "2026-12-01T00:00:00Z", wordsPhase: { from: START, until: null, state: "not_begun" } })], NOW);
    expect(html).toMatch(/ampel--red/u);
    expect(all(html, "#mwk-closures li")).toHaveLength(1);
  });
});

describe("a closure told as a whole that has begun since the read", () => {
  const lamp = (s: Row, now = NOW, extra: Row = {}): Row => lampedNow<Row>({ lamp: "green", lampReasons: [], situations: [s], ...extra }, now, new Date(READ));
  it("turns the lamp red from its start on, and only when it was to come at the read", () => {
    expect(lamp(row() as unknown as Row)).toMatchObject({ lamp: "red", lampReasons: [{ reason: "road_closed", count: 1 }] });
    expect(lamp(row() as unknown as Row, new Date(START))["lamp"]).toBe("red");
    expect(lamp(row() as unknown as Row, BEFORE)["lamp"]).toBe("green");
    for (const o of [{ validity: { ...PLAN, from: READ } }, { validity: { from: START, until: NOW.toISOString() } }, { closureScope: "ramp" }, { blocked: false }]) expect(lamp(row(o) as unknown as Row)["lamp"], JSON.stringify(o)).toBe("green");
  });
  it("joins the operator's counts, which leave announced closures out; another publisher's and a phase's do not", () => {
    const wide = { ...WIDE, closures: 2 }, roads = [{ road: "A7", ...WIDE }, { road: "A3", ...WIDE }];
    expect(lamp(row() as unknown as Row, NOW, { roadWide: wide, roads })).toMatchObject({ roadWide: { closures: 3 }, roads: [{ closures: 1 }, { closures: 0 }] });
    for (const o of [{ autobahnList: null }, { kind: "roadworks" }, { wordsPhase: { from: START, until: null, state: "not_begun" } }]) expect(lamp(row(o) as unknown as Row, NOW, { roadWide: wide, roads }), JSON.stringify(o)).toMatchObject({ lamp: "red", roadWide: wide, roads });
    expect(lamp(row() as unknown as Row, NOW, { roadWide: null, roads: null })).toMatchObject({ lamp: "red", roadWide: null, roads: null });
  });
  it("the motorway's and the Land's first block", () => {
    expect(motorway([row()], [], NOW)).toMatch(/ampel--red/u);
    const roads = readOf("listStateRoadConditions", { lamp: "green", lampReasons: [], situations: [row()], roads: [{ road: "A7", ...WIDE }] });
    const land = (now: Date): string => stateFirstHtml("de", "06", { roads, jams: null, national: null, alerts: null, weather: null, facts: null } as unknown as StateReads, now);
    expect(landCountsOf(roadsOf(roads.data)!).closures).toBe(0);
    expect(text(first(land(NOW), "#state-status")!)).toContain(BLOCKS_COPY.de.state.closures.replace("{n}", "1"));
    expect(all(land(NOW), "[data-vf-key]").length + (land(NOW).match(/autobahn\/a7/gu) ?? []).length).toBeGreaterThan(0);
    expect(land(BEFORE)).not.toMatch(/autobahn\/a7/u);
  });
  it("the place: the lamp, the roads card's sentence and the mark on the map", () => {
    const near = row({ road: "B8", sourceFamily: "town_a", autobahnList: undefined });
    const cards = (now: Date): string => renderPlaceCards("de", { roads: readOf("listRoadConditions", { lamp: "green", lampReasons: [], situations: [near] }, now), weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null } as unknown as PlaceCardReads, { label: "Ort", slug: "ort", now });
    expect(cards(NOW)).toMatch(/ampel__reason--red/u);
    expect(cards(BEFORE)).not.toMatch(/ampel__reason--red/u);
    expect(text(first(cards(NOW), "#pcard-roads")!)).toContain("1 Sperrung");
    expect(text(first(cards(BEFORE), "#pcard-roads")!)).toContain("nichts in Kraft gemeldet");
    const head = (now: Date): string => text(first(placeFirstHtml("de", cards(now), undefined, readOf("listRoadConditions", { situations: [near] }, now), [], now), "#place-status")!);
    expect(head(NOW)).toContain("1 Sperrung");
    expect(head(BEFORE)).not.toContain("Sperrung");
    expect(head(BEFORE)).toContain("nichts in Kraft gemeldet");
    const at = (now: Date): string | undefined => roadMark("de", near, "r0", "roads", readOf("listRoadConditions", {}), now)?.state;
    expect([at(BEFORE), at(NOW)]).toEqual(["yellow", "red"]);
  });
});

it("the instant of the read is the one its data's ages are of: the body may be written minutes later", () => {
  const at = (freshness: Row[] | undefined): string => {
    const meta = metaOf({ ...readOf("listRoadConditions", {}).meta, freshness });
    return readAt({ data: null, meta: meta!, heldMs: 0, stale: false }).toISOString();
  };
  const entry = (dataAsOf: string | null, ageS: number | null): Row => ({ family: "a", dataAsOf, ageS, stale: false });
  expect(at(undefined)).toBe("2026-12-25T05:55:00.000Z");
  expect(at([entry("2026-12-25T05:40:00Z", 600), entry("2026-12-25T05:49:30Z", 30), entry(null, 5), entry("2026-12-25T01:00:00Z", null)])).toBe("2026-12-25T05:50:00.000Z");
  expect(at([entry("2026-12-25T06:00:00Z", 600)])).toBe("2026-12-25T05:55:00.000Z");
});

it("one rule says whether a row is in force: by its phase, else by its own times", () => {
  const at = (validity: object | null, wordsPhase?: object): string => rowNow({ validity, wordsPhase }, NOW);
  expect([at({ from: "2026-12-25T06:04:00.001Z", until: null }), at({ from: NOW.toISOString(), until: null }), at({ from: null, until: NOW.toISOString() }), at({}), at(null)]).toEqual(["to_come", "in_force", "over", "in_force", "in_force"]);
  const phase = (state: string, from: string | null, until: string | null): string => at({ from: null, until: null }, { from, until, state });
  expect([phase("in_force", null, START), phase("ended", null, START), phase("not_begun", "2026-12-26T00:00:00Z", null), phase("not_begun", START, null)]).toEqual(["in_force", "over", "to_come", "in_force"]);
});

it("a Land's long closures leave out one that is over", () => {
  const long = (until: string | null): number => longClosures(readOf("listStateRoadConditions", { situations: [row({ validity: { from: "2026-12-20T00:00:00Z", until } })] }), NOW).length;
  expect([long(null), long(NOW.toISOString())]).toEqual([1, 0]);
});

it("a card whose only closure is not in force never says there is none, nor counts it", () => {
  const n = { closures: 0, jams: 0, roadworks: 0 };
  expect(roadsSummary("de", n, "5 km", false, "IDLE")).toBe("IDLE");
  expect(roadsSummary("de", { ...n, jams: 2 }, "5 km", false, "IDLE")).toBe("2 Staus und Unfälle im Umkreis von 5 km; keine Baustellen");
});

describe("the news list", () => {
  const news = (o: Row, lang: (typeof LIVE_LANGS)[number] = "de"): string => {
    const r = readOf("listRoadConditions", {});
    const meta = { ...r.meta, attribution: [{ ...r.meta.attribution[0]!, family: "autobahn" }] };
    return text(first(renderNewsTraffic(lang, { pages: [{ ...r, data: { situations: [row(o)] }, meta }] }, NOW), ".news-entry__when")!);
  };
  it.each(LIVE_LANGS)("%s: a phase whose end is reached is not told as ended", (lang) => {
    const w = BLOCKS_COPY[lang].entries.when;
    const phase = { validity: { from: "2026-12-01T00:00:00Z", until: "2027-03-01T00:00:00Z" }, wordsPhase: { from: "2026-12-20T06:00:00Z", until: "2026-12-25T06:03:00Z", state: "in_force" } };
    expect(news(phase, lang)).toContain(w.phaseNextUnread);
    expect(news({ ...phase, wordsPhase: { ...phase.wordsPhase, until: "2026-12-27T06:03:00Z" } }, lang)).not.toContain(w.phaseNextUnread);
  });
  it("one to come says from when, never since when", () => {
    expect(news({ validity: { from: "2026-12-26T06:00:00Z", until: "2027-03-01T00:00:00Z" } })).toMatch(/ab /u);
    expect(news({ validity: { from: "2026-12-26T06:00:00Z", until: "2027-03-01T00:00:00Z" } })).not.toMatch(/seit /u);
    expect(news({ validity: { from: "2026-12-20T06:00:00Z", until: "2027-03-01T00:00:00Z" } })).toMatch(/seit /u);
  });
});
