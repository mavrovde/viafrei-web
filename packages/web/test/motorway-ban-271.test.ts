/**
 * viafrei-api 2.7.1's lorry ban outlook (`getLorryBanOutlook`) in the motorway page's rules block and its assistant
 * example, the junctions' schematic kilometre (`MotorwayExit.km`) where today's page says one (the route's length, the
 * route example, a search hit), and the rows the along, towns and exit answers leave sparse, each said as today's card
 * says it. Rows are the contract's examples or SYNTHETIC ones.
 */
import { describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { bridgesCard } from "../src/features/motorway/bridges.js";
import { camerasCard } from "../src/features/motorway/cameras.js";
import { detoursCard } from "../src/features/motorway/detours.js";
import { exitWaysHtml } from "../src/features/motorway/exit-ways.js";
import { lorryCard } from "../src/features/motorway/lorry.js";
import { messagesCard } from "../src/features/motorway/messages.js";
import { citiesCard } from "../src/features/motorway/cities.js";
import { fetchMotorwayPageFromApi, BAN_DAYS } from "../src/features/motorway/read.js";
import { routeHtml } from "../src/features/motorway/route.js";
import { motorwaySearchHtml } from "../src/blocks/motorway-search.js";
import { askExamples, type AskInput } from "../src/features/motorway/ask-examples.js";
import { banSentences, banStatesOf, lorryBanHtml, type BanOutlook } from "../src/features/motorway/ban.js";
import { roadLengthKm } from "../src/features/motorway/junctions.js";
import { API_BASE, createApiMock, exampleOf, snapshotOf } from "./api-mock.js";

type Envelope = { data: Record<string, unknown>; meta: BlockRead["meta"] };
const NOW = new Date("2026-03-30T08:00:00Z");
const blockOf = (data: unknown, id = "getLorryBanOutlook"): BlockRead => {
  const e = exampleOf<Envelope>(id);
  return { data, meta: { ...e.meta, notesByFamily: {} }, heldMs: 0, stale: false };
};
const OUTLOOK = exampleOf<Envelope>("getLorryBanOutlook").data as unknown as BanOutlook;
const day = (date: string, o: Record<string, unknown> = {}) => ({ date, sunday: false, holiday: null, states: ["09", "14"], wholeRoute: true, fromLocal: `${date}T00:00:00+02:00`, untilLocal: `${date}T22:00:00+02:00`, ...o });
const J = (id: string, state: string | null, km: number | null, name = `Ort ${id}`) => ({ id: `58:1:${id}`, number: id, name, kind: "junction", state, lat: 50, lon: 10, km, order: Number(id) });

describe("the lorry ban's outlook (getLorryBanOutlook)", () => {
  const b = BLOCKS_COPY.de.mw.ban;
  it("asks the road's Länder in route order, an exit page its junction's own; none known: no read", () => {
    expect(banStatesOf([J("1", "09", 0), J("2", null, 1), J("3", "14", 2), J("4", "09", 3), J("5", "99", 4)], null)).toBe("09,14");
    expect(banStatesOf([J("1", "09", 0), J("3", "14", 2)], J("3", "14", 2))).toBe("14");
    // an exit the register places in no Land: the road's Länder (today's `sectionLands` fallback)
    expect(banStatesOf([J("1", "09", 0)], J("2", null, 1))).toBe("09");
    expect(banStatesOf([J("1", null, 0)], null)).toBeNull();
  });

  it("the rules block: the head, the rule with its paragraph, the next ban day with its holiday, the Länder note, the review day", () => {
    const html = lorryBanHtml("de", blockOf(OUTLOOK), NOW);
    expect(text(first(html, "h3") ?? { text: "" })).toBe(b.head);
    expect(all(html, "p").map((p) => text(p))).toEqual([b.scope, fill(b.nextOne, { list: fill(b.dayWhy, { day: "Freitag, 3. April", why: b.holiday.karfreitag }) }), `${b.landsNote} ${fill(b.reviewed, { d: "8. Oktober 2026" })}`]);
    expect(all(html, 'span[translate="no"]').map((s) => text(s))).toEqual(["§ 30 Abs. 3 StVO", "§ 30 Abs. 4 StVO"]);
    for (const r of [null, undefined, blockOf([]), blockOf(null)]) expect(lorryBanHtml("de", r, NOW)).toBe("");
  });

  it("today's ban until its end, on the whole route or only in some Länder; ban days with and without a holiday; the summer Saturdays; another year's date", () => {
    const sunday = day("2026-03-29", { sunday: true });
    const o = (x: Partial<BanOutlook>): BanOutlook => ({ ...OUTLOOK, ...x });
    const at = new Date("2026-03-29T08:00:00Z");
    expect(banSentences("de", o({ now: sunday, next: [] }), at)).toEqual([fill(b.now, { why: b.sunday, t: "22:00" })]);
    const landOnly = day("2026-06-04", { holiday: "fronleichnam", states: ["09"], wholeRoute: false });
    expect(banSentences("de", o({ now: landOnly, next: [] }), new Date("2026-06-04T08:00:00Z"))).toEqual([fill(b.nowLands, { why: b.holiday.fronleichnam, t: "22:00", lands: "Bayern" })]);
    const two = banSentences("de", o({ next: [day("2026-04-05", { sunday: true }), landOnly, day("2027-01-01", { holiday: "neujahr" })], summerSaturdays: ["2026-07-04", "2027-07-03"] }), NOW);
    expect(two).toEqual([
      fill(b.next, { list: `Sonntag, 5. April; ${fill(b.dayLands, { day: "Donnerstag, 4. Juni", why: b.holiday.fronleichnam, lands: "Bayern" })}; ${fill(b.dayWhy, { day: "Freitag, 1. Januar 2027", why: b.holiday.neujahr })}` }),
      fill(b.summer, { days: "Samstag, 4. Juli, Samstag, 3. Juli 2027" }),
    ]);
    // a holiday this copy does not hold is said by its key; a Land key it does not name is left out
    expect(banSentences("de", o({ now: day("2026-03-30", { holiday: "neu", states: ["99"], wholeRoute: false }), next: [] }), NOW)).toEqual([fill(b.nowLands, { why: "neu", t: "22:00", lands: "" })]);
    expect(banSentences("de", o({ now: null, next: [], summerSaturdays: [] }), NOW)).toEqual([]);
  });

  it("the assistant example asks the next ban and answers with the outlook; none without an answer or a sentence", () => {
    const cond = blockOf(snapshotOf<Envelope>("getMotorwayConditions")?.data, "getMotorwayConditions");
    const input = (ban: BlockRead | null): AskInput => ({ road: "A9", cond: { ...cond, stale: true }, list: null, counts: { closures: 0, roadworks: 0, jams: 0 }, reports: [], planned: null, junctions: null, ban });
    const qs = (ban: BlockRead | null) => askExamples("de", input(ban), NOW);
    const withBan = qs(blockOf(OUTLOOK));
    expect(withBan[0]?.q).toBe(`Wann gilt auf der <span translate="no">A9</span> das nächste Lkw-Fahrverbot?`);
    expect(withBan[0]?.a).toBe(fill(b.nextOne, { list: fill(b.dayWhy, { day: "Freitag, 3. April", why: b.holiday.karfreitag }) }));
    expect(qs(null).map((x) => x.q)).not.toContain(withBan[0]?.q);
    expect(qs(blockOf({ ...OUTLOOK, next: [] })).map((x) => x.q)).not.toContain(withBan[0]?.q);
  });

  it("the page asks it once, after the list, with today's seven days and the page's Länder; no Land known: not asked", async () => {
    const conditions = snapshotOf<Envelope>("getMotorwayConditions") as Envelope;
    const ok = (body: unknown) => ({ status: 200, body });
    for (const [exits, segment, states] of [
      [[J("1", "09", 0, "Erstort"), J("2", "14", 12.3, "Zweitort")], undefined, "09,14"],
      [[J("1", "09", 0, "Erstort"), J("2", "14", 12.3, "Zweitort")], "exit-2-zweitort", "14"],
      [[J("1", null, 0, "Erstort")], undefined, null],
    ] as const) {
      const m = createApiMock({ respond: { listMotorways: () => ok({ data: [{ road: "A3", name: "A3", exits }], meta: conditions.meta }), getMotorwayConditions: () => ok(structuredClone(conditions)) } });
      const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
      await fetchMotorwayPageFromApi("de", "A3", cache, segment === undefined ? {} : { segment }, () => NOW);
      const asked = m.calls.filter((c) => c.operationId === "getLorryBanOutlook").map((c) => [c.url.searchParams.get("states"), c.url.searchParams.get("days")]);
      expect(asked, String(segment)).toEqual(states === null ? [] : [[states, String(BAN_DAYS)]]);
    }
    // the list unread: no Länder, no outlook asked
    const m = createApiMock({ respond: { listMotorways: () => ({ status: 503, body: {} }), getMotorwayConditions: () => ok(structuredClone(conditions)) } });
    await fetchMotorwayPageFromApi("de", "A3", createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), {}, () => NOW);
    expect(m.calls.filter((c) => c.operationId === "getLorryBanOutlook")).toEqual([]);
  });
});

describe("the junctions' schematic kilometre (MotorwayExit.km)", () => {
  it("the road's length is its last junction's kilometre; fewer than two kilometres, or none past the start: no length", () => {
    expect(roadLengthKm([J("1", "09", 0), J("2", "09", 412.3), J("3", "09", null)])).toBe(412.3);
    expect(roadLengthKm([J("1", "09", 0), J("2", "09", Number.NaN)])).toBeNull();
    expect(roadLengthKm([J("1", "09", 0), J("2", "09", 0)])).toBeNull();
    expect(roadLengthKm([{}, { km: 3 }])).toBeNull();
  });

  it("the route says it under its ends, the route example after its answer; without one neither does", () => {
    const js = [J("1", "09", 0, "Erstort"), J("2", "14", 412.3, "Zweitort")];
    expect(text(first(routeHtml("de", "A3", js), "p.motorway__note") ?? { text: "" })).toBe(fill(BLOCKS_COPY.de.mw.page.length, { km: "412 km" }));
    expect(first(routeHtml("de", "A3", js.map((j) => ({ ...j, km: null }))), "p.motorway__note")).toBeNull();
    const cond = blockOf(snapshotOf<Envelope>("getMotorwayConditions")?.data, "getMotorwayConditions");
    const route = (junctions: typeof js) => askExamples("de", { road: "A3", cond: { ...cond, stale: true }, list: null, counts: { closures: 0, roadworks: 0, jams: 0 }, reports: [], planned: null, junctions }, NOW)[0]?.a ?? "";
    expect(route(js)).toContain(fill(BLOCKS_COPY.de.mw.ask.aRouteKm, { km: "412 km" }));
    expect(route(js.map((j) => ({ ...j, km: null })))).not.toContain(fill(BLOCKS_COPY.de.mw.ask.aRouteKm, { km: "" }).slice(0, 20));
  });

  it("a search hit on a junction says its kilometre from the start, as today's hit does; a junction without one does not", () => {
    const js = [J("1", "09", 0, "Erstort"), J("2", "14", 8, "Zweitort"), J("3", "14", null, "Drittort")];
    const hits = (find: string) => motorwaySearchHtml("de", { road: "A3", junctions: js, find, page: routeHtml("de", "A3", js), slug: (j) => `exit-${j.number ?? ""}` }, NOW);
    expect(hits("Zweitort")).toContain(fill(BLOCKS_COPY.de.mw.search.km, { km: "8,0 km" }));
    expect(hits("Drittort")).not.toContain("ab Anfang");
  });
});

describe("the rows an answer leaves sparse: today's words where a field is missing, never a blank", () => {
  const along = (data: Record<string, unknown>): BlockRead => blockOf({ ...exampleOf<Envelope>("listMotorwayAlong").data, ...data }, "listMotorwayAlong");
  const order = new Map([["58:1:1", 0]]);
  it("messages: no kind, junction, copies, author or credited list; a credited family with its own line is named by it", () => {
    const attribution = exampleOf<Envelope>("listMotorwayAlong").meta.attribution;
    const named = attribution[0]?.family ?? "";
    const html = messagesCard("en", "A3", along({ messages: { outcome: "ok", items: [{ junction: { id: "x" }, location: { lat: "x" } }, { authorFamily: null, sourceFamily: "own", creditedFamilies: [named, "own"] }], policeSight: "none" } }), NOW);
    expect(text(first(html, "#mw-m0 strong") ?? { text: "" })).toBe(BLOCKS_COPY.en.mw.messages.kinds.other);
    expect(text(first(html, "#mw-m0") ?? { text: "" })).not.toContain("identical");
    expect(first(html, "#mw-m1 .pcard__sub")).not.toBeNull();
    expect(named).not.toBe("");
  });

  it("bridges, detours, cameras: a row without its name or distance keeps its place", () => {
    expect(all(bridgesCard("en", along({ bridges: { outcome: "ok", items: [{}] } }), NOW), "li")).toHaveLength(1);
    const d = detoursCard("en", along({ messages: null, detours: { outcome: "ok", items: [{}], standing: [{ fromJunction: { id: "58:1:1", name: "Erstort", number: null } }] } }), NOW);
    expect(text(first(d.slice(d.indexOf('<p class="pcard__subhead">')), "li") ?? { text: "" })).toContain("0 m");
    expect(all(camerasCard("en", along({ webcams: { outcome: "ok", items: [{ junction: { id: "58:1:1", name: "Erstort" } }] } }), NOW), "li")).toHaveLength(1);
  });

  it("lorry networks: a block without its counts, a row at a junction the route does not hold, a row without its own start, one with a street and an end", () => {
    const html = lorryCard("de", along({ lorryNetwork: { outcome: "ok", blocks: [{ kinds: "x", odblDatabases: "x", items: [{ junctionFrom: { id: "58:1:9", name: "Fern" } }, {}, { kind: "height", value: 4, unit: "m", street: "Hauptstr.", additionalSigns: "x", junctionFrom: { id: "58:1:1", name: "Erstort", number: "1" }, junctionTo: { id: "58:1:2", name: "Zweitort", number: "2" } }, { junctionFrom: { id: "58:1:1", name: "Erstort", number: "1" } }], stretches: [{}] }], note: "", odblOffer: null } }), order, NOW);
    expect(all(html, ".entry")).toHaveLength(2);
    expect(html).toContain("Hauptstr.");
    expect(all(html, ".entry__where a").map((a) => a.attrs["href"])).toContain("#mw-j-58-1-2");
    expect(html).toContain("entry__footnote");
    expect(html).not.toContain("ODbL");
  });

  it("an exit's ways: no live word, no reach, a situation without its kind or place, a stop without its distance", () => {
    const e = exampleOf<Envelope>("getMotorwayExit").data;
    const html = exitWaysHtml("en", blockOf({ ...e, live: "live", aroundM: null, nextWithinM: null, ways: [{ direction: "pos", towards: null, situations: [{}, { kind: "spaceship" }], next: { kind: "service", name: null } }] }, "getMotorwayExit"));
    expect(all(html, ".exitways__item strong").map((s) => text(s))).toEqual([BLOCKS_COPY.en.mw.messages.kinds.warning, BLOCKS_COPY.en.mw.messages.kinds.other]);
    expect(text(first(html, ".exitways__next") ?? { text: "" })).toContain(BLOCKS_COPY.en.mw.exitWays.atJunction);
    expect(exitWaysHtml("en", blockOf({ ...e, live: null }, "getMotorwayExit"))).toContain(BLOCKS_COPY.en.mw.exitWays.unread);
  });

  it("towns: a row without its name, exit distance, place or key keeps its place, keyed by its id, else unkeyed", () => {
    const t = (exampleOf<{ data: Record<string, unknown>[]; meta: BlockRead["meta"] }>("listMotorwayPlaces").data[0] ?? {});
    const html = citiesCard("de", "A3", blockOf([{ ...t, name: null, exitM: null, location: null, ags: null }, { ...t, ags: null, id: null }], "listMotorwayPlaces"), NOW);
    expect(all(html, "li").map((li) => li.attrs["id"])).toEqual([`mw-city-${String(t["id"])}`, "mw-city-"]);
  });
});
