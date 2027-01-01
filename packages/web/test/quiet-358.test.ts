/**
 * "Nothing is reported" and "the next report" speak for all a page shows (viafrei-web#358; `blocks/quiet.ts`): held on the
 * rendered page of every kind that says it, for another source's report, a source that is missing, a lamp with a reason and
 * a place where it is truly quiet.
 */
import { PAGE_HEAD_COPY } from "@viafrei/design";
import { first, text } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { placeFirstHtml } from "../src/blocks/place-cards.js";
import { gapIn, isQuiet, type Known, saidOr } from "../src/blocks/quiet.js";
import { roadsOnMap } from "../src/features/live-map/roads.js";
import type { MotorwayReads } from "../src/features/motorway/page-parts.js";
import { renderMotorwayPage } from "../src/features/motorway/page.js";
import { type Junction, junctionSlug } from "../src/features/motorway/route.js";
import { roadsSummary } from "../src/features/place/roads.js";
import { chipsHtml, type StationChips } from "../src/features/station/chips.js";
import { stationFirstHtml } from "../src/features/station/first.js";
import { stateFirstHtml } from "../src/features/state/first.js";
import { renderStateIndex } from "../src/features/state/index-page.js";
import type { StateReads } from "../src/features/state/read.js";
import { LANDS } from "../src/shared/lands.js";
import { LIVE_LANGS } from "../src/site/pages.js";

const NOW = new Date("2026-12-29T10:00:00Z");
const JUNCTIONS: readonly Junction[] = Array.from({ length: 4 }, (_, i) => ({ id: `j${String(i)}`, number: String(i), name: `Ort ${String(i)}`, kind: "junction", state: null, lat: 50 + i / 10, lon: 9, order: i }));
const EXIT = JUNCTIONS[1]!;
const POLICE = { family: "polizei_muster", domain: "roads", publisher: "Polizei Muster", text: "Meldungen: Polizei Musterland, CC BY 4.0", licence: "CC BY 4.0", licenceUrl: "https://example.org/l", shareAlike: false, shareAlikeOffer: null, termsUrl: null, sourceUrl: "https://example.org/p" };
const META = { generatedAt: NOW.toISOString(), asOf: null, freshness: [], attribution: [] as unknown[], notes: { condition: [], purpose: [] }, notesByFamily: {} };
const read = (data: unknown, o: Partial<BlockRead> = {}, attribution: readonly unknown[] = []): BlockRead => ({ data, meta: { ...META, attribution }, heldMs: 0, stale: false, ...o }) as unknown as BlockRead;
const nothing = { closures: 0, jams: 0, warnings: 0, roadworks: 0 };
const conditions = (o: Record<string, unknown> = {}): unknown => ({ lamp: "green", lampReasons: [], situations: [], roadWide: nothing, roadStatus: { items: [], missingSources: [] }, sight: [], sourceStamps: [], ...o });
const way = (direction: string, name: string, situations: readonly unknown[] = []) => ({ direction, towards: { name }, situations, next: null });
const ways = (o: Record<string, unknown> = {}): unknown => ({ live: "live", aroundM: 10_000, nextWithinM: 50_000, ways: [way("pos", "Nord"), way("neg", "Süd")], ...o });
const along = (items: readonly unknown[] = [], o: Record<string, unknown> = {}): unknown => ({ messages: { outcome: items.length === 0 ? "empty" : "ok", items, policeSight: [], toldByLand: 0, truncated: false, ...o } });
const jam = (lat: number, o: Record<string, unknown> = {}) => ({ kind: "jam", sourceFamily: POLICE.family, creditedFamilies: [], title: "Stau", since: "2026-12-29T09:00:00Z", until: null, location: { lat, lon: 9 }, headline: "Stau", description: null, position: null, directionText: null, validity: { from: "2026-12-29T09:00:00Z", until: null }, ...o });
/** Today's hours of a road without a jam; `o` changes the last one. */
const hours = (o: Record<string, unknown> = {}): unknown => ({ hours: [0, 1, 2].map((hour) => ({ hour, observed: true, reached: true, jams: 0, items: [], ...(hour === 2 ? o : {}) })) });
const QUIET: MotorwayReads = {
  cond: read(conditions()), exitLamp: read(conditions()), list: read([{ road: "A7", exits: JUNCTIONS }]), exitWays: read(ways()), messages: read(along(), {}, [POLICE]), weather: read({ warnings: [] }),
  timeline: read(hours()), crossings: null, roadWeather: null, places: null,
};
const page = (o: Partial<MotorwayReads>, exit: Junction | null = EXIT): string => {
  const r = renderMotorwayPage("de", "A7", { ...QUIET, ...o }, exit === null ? undefined : junctionSlug(exit), NOW);
  return r.kind === "page" ? r.html : expect.fail(r.kind);
};
const status = (html: string): string => text(first(html, "#road-status .statusline__text")!).split(" · Stand")[0]!;
/** Every way a page of a motorway has to say that nothing is reported, and that this one is the next. */
const C = BLOCKS_COPY.de;
const CLAIMS = [PAGE_HEAD_COPY.de.nothing, "ist auf der A7 nichts gemeldet", C.mw.exitWays.nothing.split("{d}")[1]!, C.mw.page.quiet.split("(")[0]!, "derzeit nichts gemeldet", "nichts gemeldet —", "derzeit kein", C.mw.timeline.timelineQuiet];
const claims = (html: string): readonly string[] => CLAIMS.filter((x) => text(first(html, "section")!).includes(x));
const NOTE = C.gap.note;

const REPORTS_MISSING: readonly (readonly [string, Partial<MotorwayReads>])[] = [
  ["the conditions name a source that did not answer", { cond: read(conditions({ roadStatus: { items: [], missingSources: ["autobahn"] } })) }],
  ["the messages did not come", { messages: null }],
  ["the messages could not be read", { messages: read(along([], { outcome: "unavailable" })) }],
  ["the messages are an old answer", { messages: read(along(), { stale: true }) }],
];

describe("an exit's page", () => {
  it("truly quiet: says how far nothing is reported, on either way too", () => {
    const html = page({});
    expect(status(html)).toBe("Bis 10 km Entfernung ist auf der A7 nichts gemeldet.");
    expect(html.split('class="exitways__none"')).toHaveLength(3);
  });
  it("a junction that is on no stretch has no lamp of its own to ask: that is no missing answer", () => {
    expect(status(page({ exitLamp: undefined }))).toBe("Bis 10 km Entfernung ist auf der A7 nichts gemeldet.");
  });
  it.each<readonly [string, Partial<MotorwayReads>]>([...REPORTS_MISSING, ["its own answer did not come", { exitWays: null }], ["its own answer is old", { exitWays: read(ways({ live: "stale" })) }], ["its junction's lamp did not come", { exitLamp: null }], ["the weather warnings did not come", { weather: null }]])("%s: that is said, and neither 'nothing' nor 'next'", (_, o) => {
    const html = page(o);
    expect(status(html)).toBe(NOTE);
    expect(html).not.toContain("nichts gemeldet");
  });
  it("a missing source beside a report: no report is called the next one", () => {
    const html = page({ exitWays: read(ways({ ways: [way("pos", "Nord", [{ kind: "jam", id: "x", aheadM: 900, distanceM: 900 }])] })), messages: null });
    expect(status(html)).toBe(NOTE);
  });
  it("another source's jam near it is the next report, credited, and the ways say nothing of 'nothing'", () => {
    const html = page({ messages: read(along([jam(50.12)]), {}, [POLICE]) });
    expect(status(html)).toMatch(/^Nächste Meldung: Stau, 2,2 km, seit /u);
    expect(claims(html)).toEqual([]);
    expect(text(first(html, "#page-first")!)).toContain("Polizei Musterland");
  });
  it("the nearest of both sets is the next one", () => {
    const own = (m: number) => read(ways({ ways: [way("pos", "Nord", [{ kind: "roadworks", id: "x", aheadM: m, distanceM: m }]), way("neg", "Süd")] }));
    const messages = read(along([jam(50.12)]), {}, [POLICE]);
    expect(status(page({ exitWays: own(900), messages }))).toMatch(/^Nächste Meldung, Richtung Nord: Baustelle, 900 m danach/u);
    expect(status(page({ exitWays: own(9000), messages }))).toMatch(/^Nächste Meldung: Stau, 2,2 km/u);
  });
  it("a message that says no place is counted, not placed", () => {
    expect(status(page({ messages: read(along([jam(50, { location: null })])) }))).toBe("1 Stau");
  });
  it("a lamp with a reason says it, alone or before the next report", () => {
    const exitLamp = read(conditions({ lamp: "red", lampReasons: [{ reason: "road_closed", lamp: "red", count: 3 }] }));
    const html = page({ exitLamp });
    expect(status(html)).toBe("Vollsperrung · 3 ×");
    expect(html).not.toContain("nichts gemeldet");
    expect(status(page({ exitLamp, messages: read(along([jam(50.12)]), {}, [POLICE]) }))).toMatch(/^Vollsperrung · 3 ×\. Nächste Meldung: Stau/u);
  });
});

describe("a motorway's page", () => {
  it("truly quiet: says so, in its questions too", () => {
    const html = page({}, null);
    expect(status(html)).toBe(PAGE_HEAD_COPY.de.nothing);
    expect(html).toContain("derzeit kein Stau gemeldet");
  });
  it.each(REPORTS_MISSING)("%s: that is said, and nothing of 'nothing'", (_, o) => {
    const html = page(o, null);
    expect(status(html)).toBe(NOTE);
    expect(claims(html)).toEqual([]);
  });
  it("a jam another source reports is said, in the questions too, and nothing of 'nothing'", () => {
    const html = page({ messages: read(along([jam(50.12)]), {}, [POLICE]) }, null);
    expect(status(html)).toBe("1 Stau");
    // the questions on closures and works are true: neither is listed
    expect(text(first(html, ".motorway-faq")!)).toContain("1 Stau");
    expect(claims(html).filter((x) => x !== "derzeit kein")).toEqual([]);
    expect(html).not.toContain("derzeit kein Stau");
  });
  it("a lamp with a reason says it", () => {
    const html = page({ cond: read(conditions({ lamp: "amber", lampReasons: [{ reason: "warning", lamp: "amber", count: 2 }] })) }, null);
    expect(status(html)).toBe("Warnmeldung · 2 ×");
  });
  it.each<readonly [string, Partial<MotorwayReads>]>([
    ...REPORTS_MISSING,
    ["today's hours are an old answer", { timeline: read(hours(), { stale: true }) }],
    ["today's hours lack a source", { timeline: read(hours(), { meta: { ...META, warnings: [{ code: "partial", detail: "The entries of these sources may be missing: x" }] } as unknown as BlockRead["meta"] }) }],
    ["an hour of today that nobody observed", { timeline: read(hours({ observed: false })) }],
    ["a jam another source reports", { messages: read(along([jam(50.12)]), {}, [POLICE]) }],
  ])("today's strip, %s: not said to be without a jam", (_, o) => {
    expect(first(page({}, null), "#mw-tl .timeline__quiet")).not.toBeNull();
    const html = page(o, null);
    expect(first(html, "#mw-tl")).not.toBeNull();
    expect(first(html, ".timeline__quiet")).toBeNull();
  });
  it("works between two phases are listed and not counted as in force, as on a Land's page", () => {
    const phased = (state: string, from: string): BlockRead => read(along([jam(50.12, { kind: "roadworks", since: "2026-12-01T00:00:00Z", until: "2027-03-01T00:00:00Z", wordsPhase: { from, until: null, state } })]), {}, [POLICE]);
    expect(status(page({ messages: phased("not_begun", "2027-01-10T00:00:00Z") }, null))).toBe(PAGE_HEAD_COPY.de.nothing);
    expect(status(page({ messages: phased("in_force", "2026-12-20T00:00:00Z") }, null))).toBe("1 Baustelle");
  });
  it("a weather warning it lists is said", () => {
    const weather = read({ warnings: [{ warning: { headline: "Sturm", level: 1, validity: {} }, stretch: null }] });
    expect(status(page({ weather }, null))).toBe(`${C.mw.cards.kind.weather}: 1`);
  });
});

describe("a Land's page", () => {
  const roads = [{ road: "A7", ...nothing }];
  const land = (data: Record<string, unknown>, jams: BlockRead | null = read({ situations: [] })): string => {
    const reads = { roads: read({ lamp: "green", lampReasons: [], roads, situations: [], ...data }), jams, weather: null, facts: null } as unknown as StateReads;
    return text(first(stateFirstHtml("de", "06", reads, NOW), "#state-status .statusline__text")!).split(" · Stand")[0]!;
  };
  it.each([
    ["truly quiet", land({}), "Autobahnen in Hessen: nichts gemeldet"],
    ["another source's report", land({ situations: [jam(50)] }), "Autobahnen in Hessen: 1 Stau"],
    ["a lamp with a reason", land({ lamp: "amber", lampReasons: [{ reason: "warning", lamp: "amber", count: 2 }] }), "Autobahnen in Hessen: Warnmeldung · 2 ×"],
    ["a missing source", land({ roadStatus: { missingSources: ["autobahn"] } }), NOTE],
    ["its jams did not come", land({}, null), NOTE],
  ])("%s", (_, said, wanted) => expect(said).toBe(wanted));
});

describe("the index of the Länder", () => {
  const t = C.state;
  const index = (data: Record<string, unknown>, o: Partial<BlockRead> = {}): { readonly row: string; readonly note: boolean } => {
    const quiet = { lamp: "green", lampReasons: [], roads: [{ road: "A7", ...nothing }], situations: [] };
    const html = renderStateIndex("de", LANDS.map((_, i) => read({ ...quiet, ...(i === 0 ? data : {}) }, i === 0 ? o : {})))!;
    return { row: text(first(html, ".stateindex__counts") ?? { text: "" }), note: html.includes(NOTE) };
  };
  it.each([
    ["truly quiet", index({}), { row: t.indexNothing, note: false }],
    ["a lamp with a reason", index({ lamp: "amber", lampReasons: [{ reason: "warning", lamp: "amber", count: 2 }] }), { row: "Warnmeldung · 2 ×", note: false }],
    ["another source's report", index({ situations: [jam(50)] }), { row: "1 Stau", note: false }],
    // the first row says nothing then: the one shown is the next Land's
    ["a missing source", index({ roadStatus: { missingSources: ["x"] } }), { row: t.indexNothing, note: true }],
  ])("%s", (_, said, wanted) => expect(said).toEqual(wanted));
  it("a Land whose answer lacks a source has no word after its lamp", () => {
    const rows = LANDS.map(() => read({ lamp: "green", lampReasons: [], roads: [{ road: "A7", ...nothing }], situations: [], roadStatus: { missingSources: ["x"] } }));
    const html = renderStateIndex("de", rows)!;
    expect(first(html, ".stateindex__counts")).toBeNull();
    expect(html.split(NOTE)).toHaveLength(2);
  });
});

describe("a town's page", () => {
  const lamp = (w: string): string => `<div class="ampel--${w}"></div>`;
  const said = (w: string, data: Record<string, unknown>, reason?: string): string => text(first(placeFirstHtml("de", lamp(w), reason, read({ situations: [], ...data }), [], NOW), ".statusline__text")!).split(" · Stand")[0]!;
  const later = { ...jam(50), kind: "closure", blocked: true, validity: { from: "2027-01-01T00:00:00Z", until: null } };
  it.each([
    ["truly quiet", said("green", {}), PAGE_HEAD_COPY.de.nothing],
    ["a report", said("green", { situations: [jam(50)] }), "1 Stau"],
    ["a lamp with a reason", said("yellow", {}, "Sturm"), "Sturm"],
    ["a missing source", said("green", { roadStatus: { missingSources: ["autobahn"] } }), NOTE],
    ["a missing source beside a closure still to come", said("green", { situations: [later], roadStatus: { missingSources: ["autobahn"] } }), NOTE],
  ])("%s", (_, x, wanted) => expect(x).toBe(wanted));
  it("its roads card: a missing source is said before that nothing is in force", () => {
    const none = { closures: 0, jams: 0, roadworks: 0 };
    expect(roadsSummary("de", none, "5 km", true, "IDLE")).toBe(NOTE);
    expect(roadsSummary("de", none, "5 km", false, "IDLE")).toBe("IDLE");
  });
});

describe("a station's page", () => {
  type Input = Parameters<typeof stationFirstHtml>[1];
  const said = (o: Partial<Input>): string => text(first(stationFirstHtml("de", { slug: "x", ampel: { lamp: "green", reasons: [], lines: [] }, stand: "", lifts: { out: 0, units: 2 }, alerts: 0, roads: nothing, roadsAhead: null, gap: false, departures: [], hasPlatforms: false, cards: { board: "", lifts: "", alerts: "" }, lead: "", ...o }, NOW), ".statusline__text")!).replace(/ · $/u, "");
  it.each<readonly [string, Partial<Input>, string]>([
    ["truly quiet", {}, C.station.rail.green],
    ["a message it lists", { alerts: 2 }, "Störungsmeldungen: 2"],
    ["a lift out of service", { lifts: { out: 1, units: 2 } }, fill(C.stationTop.lifts, { n: 1 })],
    ["a report on the roads around", { roads: { ...nothing, closures: 1 } }, "Straßen: 1 Sperrung"],
    ["only messages still to come on the roads around", { roadsAhead: "12:00" }, fill(C.mw.ampel.greenListed, { t: "12:00" })],
    ["a missing source", { gap: true }, NOTE],
    ["a missing source beside messages still to come", { gap: true, roadsAhead: "12:00" }, NOTE],
    ["a lamp with a reason", { ampel: { lamp: "yellow", reasons: [{ kind: "platform", n: 3 }], lines: [] } }, "Gleiswechsel: 3"],
  ])("%s", (_, o, wanted) => expect(said(o)).toBe(wanted));
});

describe("a station's chips", () => {
  const live = C.station.live;
  const chips = (o: Partial<StationChips>): string => chipsHtml("de", { alertsGap: false, liftsGap: false, alerts: 0, liftsOut: 0, cancelled: null, stepFree: null, liveAt: null, ...o });
  it("none is said of messages and lifts only where no source is missing", () => {
    expect([chips({}).includes(live.chipNoAlerts), chips({}).includes(live.chipLiftsOk)]).toEqual([true, true]);
    expect([chips({ alertsGap: true }).includes(live.chipNoAlerts), chips({ alertsGap: true }).includes(live.chipLiftsOk)]).toEqual([false, true]);
    expect(chips({ alertsGap: true, liftsGap: true })).toBe("");
    expect(text(first(chips({ alertsGap: true, alerts: 2 }), "li")!)).toContain("2");
  });
});

describe("the map's roads", () => {
  it("a road is only told free that is", () => {
    const label = (state: string): string => roadsOnMap("de", ["A7"], { roads: [{ road: "A7", state, counts: nothing }] })[0]!.label;
    expect([label("free"), label("closure")]).toEqual([`A7 · ${C.lmap.nothing}`, "A7"]);
  });
});

describe("the rule", () => {
  it("says the first thing known, in its order; nothing only when nothing is known", () => {
    const all: Known = { counts: "a", reason: "b", gap: true, others: "d", idle: "e" };
    const steps: Known[] = [all, { ...all, counts: "" }, { ...all, counts: null, reason: null }, { gap: false, others: "d", idle: "e" }, { gap: false, idle: "e" }, { gap: false }];
    expect(steps.map((k) => saidOr("de", k, "none"))).toEqual(["a", "b", NOTE, "d", "e", "none"]);
    expect(steps.map((k) => isQuiet("de", k))).toEqual([false, false, false, false, false, true]);
  });
  it("an answer that did not come, is old or lacks a source is a gap; one that was not asked for is none", () => {
    expect([gapIn(), gapIn(undefined), gapIn(read({})), gapIn(read({}), null), gapIn(read({}, { stale: true })), gapIn(read({ roadStatus: { missingSources: ["x"] } }))]).toEqual([false, false, false, true, true, true]);
  });
  it("a list a lead cuts says so in every language", () => {
    for (const lang of LIVE_LANGS) expect(BLOCKS_COPY[lang].lead.among, lang).toMatch(/\{list\}.*\S|\S.*\{list\}/u);
  });
});
