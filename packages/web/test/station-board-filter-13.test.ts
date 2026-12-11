/**
 * The station board's filters from viafrei-api (viafrei-web#13), mock first: the proposed `listStationDepartures`
 * filters with their `BoardWindow.choices` (SYNTHETIC example), against the recorded answers (`api-snapshots/`).
 */
import { afterEach, describe, expect, it } from "vitest";
import { all, first, text, type El } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { berlinInstant, boardChoicesOf, boardFilterForm, boardFilterOf, boardFilterQuery, boardHref, boardParams, boardStartOf, clockChoices, isFiltered, NO_FILTER, placeText, type BoardChoices } from "../src/blocks/station-board-filter.js";
import { resolveStationPageFromApi } from "../src/lib/station-page.js";
import { LIVE_LANGS as LANGS } from "../src/site/pages.js";
import { API_BASE, UNRECORDED, createApiMock, problem, snapshotOf, withAddedFields, type ApiMock, type MockReply } from "./api-mock.js";

type Env = { data: unknown; meta: Record<string, unknown> & { generatedAt: string } };
const snap = (id: string): Env => {
  const s = snapshotOf<Env>(id);
  if (s === undefined) throw new Error(`no recorded ${id}`);
  return structuredClone(s);
};
const ok = (body: unknown): MockReply => ({ status: 200, body });
const NOW = new Date(snap("listStationDepartures").meta.generatedAt);
const one = (html: string | El, sel: string): El => {
  const e = first(html, sel);
  if (e === null) throw new Error(`no ${sel}`);
  return e;
};

type Example = { stationId: string; header: Record<string, unknown> };
const EXAMPLE = UNRECORDED.keys["getStationPage.stationId"]?.["x-example"] as Example;
const CHOICES = (UNRECORDED.fields["BoardWindow.choices"]?.["x-example"] as unknown as { otherwise: Record<string, unknown> }).otherwise;

/** The recorded page answer under the proposal's register header (its slug). */
const pageOf = (): Env => {
  const s = snap("getStationPage");
  for (const x of (s.data as { sections: (Record<string, unknown> & { id: string })[] }).sections) if (x.id === "header") x["header"] = { ...EXAMPLE.header };
  return s;
};
/** The recorded board with the proposed choices, or as recorded (`plain`); `departures` replaces the rows. */
const boardOf = (o: { readonly plain?: boolean; readonly departures?: unknown[] } = {}): Env => {
  const s = o.plain === true ? snap("listStationDepartures") : withAddedFields("listStationDepartures", snap("listStationDepartures"), ["BoardWindow.choices"]);
  if (o.departures !== undefined) (s.data as { departures: unknown[] }).departures = o.departures;
  return s;
};

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
// the board parameters (direction, travel, platform, to, line, issues, step_free) are the contract's since ecee25e5
const pageUnder = async (query: string, board: (u: URL) => MockReply = () => ok(boardOf()), lang: (typeof LANGS)[number] = "de") => {
  const m = createApiMock({ respond: { getStationPage: (u) => (decodeURIComponent(u.pathname.split("/")[3] ?? "") === EXAMPLE.stationId ? ok(pageOf()) : problem(404, "not-found")), listStationDepartures: board, listNearby: () => problem(503, "unavailable") } });
  mocks.push(m);
  const a = await resolveStationPageFromApi(lang, "koeln-hbf", { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), now: () => NOW }, new URLSearchParams(query));
  if (a.kind !== "page") throw new Error(`no page: ${a.kind}`);
  const boards = m.calls.filter((c) => c.operationId === "listStationDepartures").map((c) => Object.fromEntries(c.url.searchParams));
  return { a, boards, card: one(a.html, "#pcard-station-board") };
};

describe("the station board's choices in the address", () => {
  it("takes each choice by its own shape, drops anything else, and writes them back in the main app's order", () => {
    const f = boardFilterOf(new URLSearchParams("stepfree=1&issues=1&at=07:30&line=U%202&to=Bonn%20Hbf&platform=S12&mode=sbahn&side=arr&evil=1"));
    expect(f).toEqual({ side: "arr", mode: "sbahn", platform: "s12", to: "Bonn Hbf", line: "U 2", time: { kind: "at", hhmm: "07:30" }, issues: true, stepFree: true });
    expect(boardFilterQuery(f)).toEqual([["side", "arr"], ["mode", "sbahn"], ["platform", "s12"], ["to", "Bonn Hbf"], ["line", "U 2"], ["at", "07:30"], ["issues", "1"], ["stepfree", "1"]]);
    // a malformed choice is no choice: the bare board
    expect(boardFilterOf(new URLSearchParams("mode=plane&platform=12345&time=45&at=25:00&issues=yes&side=up&to=%3Cscript%3E"))).toEqual({ ...NO_FILTER, to: "script" });
    expect(boardFilterOf(new URLSearchParams("time=60")).time).toEqual({ kind: "in", min: 60 });
    expect(isFiltered(NO_FILTER)).toBe(false);
    for (const k of ["side=arr", "mode=bus", "platform=5", "to=Bonn", "line=U2", "time=30", "at=07:30", "issues=1", "stepfree=1"]) expect(isFiltered(boardFilterOf(new URLSearchParams(k))), k).toBe(true);
    expect(boardHref("en", "koeln-hbf", NO_FILTER)).toBe("/en/station/koeln-hbf#pcard-station-board");
    expect(boardHref("de", "koeln-hbf", { ...NO_FILTER, to: "Frankfurt (Main) Hbf" })).toBe("/de/station/koeln-hbf?to=Frankfurt+%28Main%29+Hbf#pcard-station-board");
  });

  it("asks the API to keep them: the name on its own side only, a time as the window's start", () => {
    const f = boardFilterOf(new URLSearchParams("mode=regional&platform=5&to=Bonn&line=RE5&time=30&issues=1&stepfree=1"));
    const from = new Date(NOW.getTime() + 30 * 60_000).toISOString();
    expect(boardParams(f, "dep", NOW)).toEqual({ travel: "regional", platform: "5", to: "Bonn", line: "RE5", issues: true, step_free: true, from });
    expect(boardParams(f, "arr", NOW)).toEqual({ direction: "arrivals", travel: "regional", platform: "5", line: "RE5", issues: true, step_free: true, from });
    expect(boardParams({ ...f, side: "arr" }, "arr", NOW)).toMatchObject({ direction: "arrivals", to: "Bonn" });
    expect(boardParams(NO_FILTER, "dep", NOW)).toEqual({});
  });

  it("starts a clock time on the Berlin clock, today or once passed tomorrow, across the clock change", () => {
    // NOW is 19:45 Berlin (CET): 20:30 is today, 07:30 tomorrow
    expect(boardStartOf({ kind: "at", hhmm: "20:30" }, NOW)?.toISOString()).toBe("2026-12-01T19:30:00.000Z");
    expect(boardStartOf({ kind: "at", hhmm: "07:30" }, NOW)?.toISOString()).toBe("2026-12-02T06:30:00.000Z");
    expect(boardStartOf({ kind: "now" }, NOW)).toBeNull();
    // the summer clock (CEST) and the day the clocks go back
    expect(berlinInstant(new Date("2026-07-01T10:00:00Z"), 0, 8, 0).toISOString()).toBe("2026-07-01T06:00:00.000Z");
    expect(berlinInstant(new Date("2026-10-24T10:00:00Z"), 1, 12, 0).toISOString()).toBe("2026-10-25T11:00:00.000Z");
    expect(clockChoices(NOW, 3)).toEqual(["20:00", "20:30", "21:00"]);
  });

  it("reads the proposed choices, and holds none that are not of their shape", () => {
    const c = boardChoicesOf(boardOf().data);
    expect(c).toMatchObject({ total: 38, issues: 4, stepFree: 11, dropped: null });
    expect(c?.travel.map((x) => x.mode)).toEqual(["long", "regional", "sbahn", "tram", "bus"]);
    expect(boardChoicesOf(boardOf({ plain: true }).data)).toBeNull();
    for (const bad of [{ ...CHOICES, total: -1 }, { ...CHOICES, places: "x" }, { ...CHOICES, stepFree: "x" }, { ...CHOICES, names: null }]) expect(boardChoicesOf({ window: { choices: bad } })).toBeNull();
    // a row of an unknown mode, place kind or no count is left out, the rest kept
    const odd = boardChoicesOf({ window: { choices: { ...CHOICES, travel: [{ mode: "plane", n: 3 }, { mode: "bus", n: 0 }, { mode: "tram", n: 2 }], places: [{ value: "9", kind: "pier", key: "9", n: 1 }] } } });
    expect(odd?.travel).toEqual([{ mode: "tram", n: 2 }]);
    expect(odd?.places).toEqual([]);
  });

  it("the form's time: a clock time asked that is not among the half hours offered is offered first, chosen", () => {
    const c = boardChoicesOf(boardOf().data);
    if (c === null) throw new Error("no choices");
    const html = boardFilterForm("de", "koeln-hbf", { ...NO_FILTER, time: { kind: "at", hhmm: "07:10" } }, c, NOW);
    const opts = all(html, 'select[name="time"] optgroup option');
    expect(opts[0]?.attrs["value"]).toBe("07:10");
    expect("selected" in (opts[0]?.attrs ?? {})).toBe(true);
    expect(opts.length).toBe(1 + clockChoices(NOW).length);
    const offered = boardFilterForm("de", "koeln-hbf", { ...NO_FILTER, time: { kind: "at", hhmm: clockChoices(NOW)[2] ?? "" } }, c, NOW);
    expect(all(offered, 'select[name="time"] optgroup option').length).toBe(clockChoices(NOW).length);
  });
});

describe("the form's places and the note of a place the mode has not (SYNTHETIC choices)", () => {
  const base: BoardChoices = { total: 9, travel: [{ mode: "bus", n: 5 }, { mode: "tram", n: 4 }], places: [], destinations: [], names: [], issues: 0, stepFree: null, dropped: null };
  const K = BLOCKS_COPY.en.station.live.f;
  const W = BLOCKS_COPY.en.board;

  it("one kind of place: its options stand bare, no group; two kinds: each its group", () => {
    const tracks = boardFilterForm("en", "koeln-hbf", NO_FILTER, { ...base, places: [{ value: "1", kind: "track", key: "1", n: 3 }, { value: "2", kind: "plain", key: "2", n: 2 }] }, NOW);
    expect(all(tracks, 'select[name="platform"] optgroup')).toEqual([]);
    expect(all(tracks, 'select[name="platform"] option').map(text)).toEqual([W.every, `${placeText("en", "track", "1")} (3)`, `${placeText("en", "plain", "2")} (2)`]);
    const mixed = boardFilterForm("en", "koeln-hbf", NO_FILTER, { ...base, places: [{ value: "1", kind: "track", key: "1", n: 3 }, { value: "A", kind: "stand", key: "A", n: 2 }] }, NOW);
    expect(all(mixed, 'select[name="platform"] optgroup').map((g) => g.attrs["label"])).toEqual([K.groups.track, K.groups.stand]);
  });

  it("a dropped place under a chosen mode: named by its kind where the answer gives one, else by its value; no mode, no note", () => {
    const note = (dropped: BoardChoices["dropped"], mode: "bus" | null) => {
      const el = first(boardFilterForm("en", "koeln-hbf", { ...NO_FILTER, mode }, { ...base, dropped }, NOW), "p.stpage__note");
      return el === null ? null : text(el);
    };
    expect(note({ value: "7", kind: "stand", key: "7" }, "bus")).toBe(fill(K.dropped, { p: placeText("en", "stand", "7"), mode: W.modes.bus }));
    expect(note({ value: "Gleis 7", kind: null, key: null }, "bus")).toBe(fill(K.dropped, { p: "Gleis 7", mode: W.modes.bus }));
    expect(note({ value: "7", kind: "stand", key: "7" }, null)).toBeNull();
  });
});

describe("the station board under the choices, from the API", () => {
  it("asks the API with the choices and writes the form from its counts, the address a variant", async () => {
    const { a, boards, card } = await pageUnder("mode=regional&platform=5&to=Bonn%20Hbf&issues=1");
    expect(boards).toEqual([
      { limit: "15", travel: "regional", platform: "5", to: "Bonn Hbf", issues: "true", choices: "true", lang: "de" },
      { limit: "15", direction: "arrivals", travel: "regional", platform: "5", issues: "true", choices: "true", lang: "de" },
    ]);
    expect(a.variant).toBe(true);
    const l = BLOCKS_COPY.de.station.live;
    const form = one(card, "form.stlive__filter");
    expect(form.attrs["action"]).toBe("/de/station/koeln-hbf#pcard-station-board");
    expect(text(one(form, "legend"))).toBe(l.filterLegend);
    // every mode the answer counts, each with its count; the chosen one checked
    const modes = all(form, ".stlive__modes label");
    expect(modes.map((x) => text(x).trim())).toEqual(["alle Verkehrsmittel", "Fernverkehr 9", "Regionalverkehr 12", "S-Bahn 6", "Straßenbahn 7", "Bus 4"]);
    expect(all(form, 'input[name="mode"][checked]').map((x) => x.attrs["value"])).toEqual(["regional"]);
    // the places grouped Gleis / Steig / Bussteig, the chosen one selected
    expect(all(form, "optgroup").map((x) => x.attrs["label"])).toEqual(["Gleis", "Steig", "Bussteig", "Uhrzeit wählen"]);
    expect(all(form, 'select[name="platform"] option').map((x) => text(x))).toEqual(["alle", "Gleis 2 (5)", "Gleis 5 (4)", "Steig 3 (3)", "Bussteig 1 (4)"]);
    expect(one(form, 'option[selected][value="5"]')).toBeTruthy();
    expect(one(form, 'input[name="to"]').attrs["value"]).toBe("Bonn Hbf");
    expect(all(form, ".stlive__checks label").map((x) => text(x).trim())).toEqual(["Nur Störungen 4", "Stufenfrei 11"]);
    expect(one(form, ".stlive__reset").attrs["href"]).toBe("/de/station/koeln-hbf#pcard-station-board");
    // the frequent destinations, each a link applying it; the board's names as the box's suggestions
    expect(all(card, ".stlive__dests a").map((x) => [x.attrs["href"], text(x)])).toEqual([
      ["/de/station/koeln-hbf?mode=regional&platform=5&to=Bonn+Hbf&issues=1#pcard-station-board", "Bonn Hbf 6"],
      ["/de/station/koeln-hbf?mode=regional&platform=5&to=Aachen+Hbf&issues=1#pcard-station-board", "Aachen Hbf 4"],
      ["/de/station/koeln-hbf?mode=regional&platform=5&to=Dortmund+Hbf&issues=1#pcard-station-board", "Dortmund Hbf 3"],
    ]);
    expect(all(card, ".place-suggest__list .place-opt__name").map((x) => text(x))).toHaveLength(5);
    // what the answer kept of its window: the recorded matched of the choices' total; no mode chips beside the form
    const rec = (boardOf().data as { window: { matched: number } }).window.matched;
    expect(text(one(card, "#pcard-station-board-dep .stlive__count"))).toBe(fill(l.filtered, { n: rec, total: 38 }));
    expect(all(card, ".tmchips")).toHaveLength(0);
  });

  it("writes the arrivals' side under side=arr: its tab chosen, its name box the origin, the departures without the name", async () => {
    const { boards, card } = await pageUnder("side=arr&to=Bonn");
    expect(boards[0]).not.toHaveProperty("to");
    expect(boards[1]).toMatchObject({ direction: "arrivals", to: "Bonn" });
    expect(one(card, "#pcard-station-board-tab-arr").attrs["aria-selected"]).toBe("true");
    expect(one(card, "#pcard-station-board-tab-dep").attrs["aria-selected"]).toBe("false");
    expect(one(card, 'input[name="side"]').attrs["value"]).toBe("arr");
    expect(all(card, ".stlive__filter label").map((x) => text(x).trim())).toContain(BLOCKS_COPY.de.station.live.f.from);
  });

  it("says a chosen time in the lead, and that nothing matches when the API keeps no row of its window", async () => {
    const { card } = await pageUnder("time=60&stepfree=1", () => ok(boardOf({ departures: [] })));
    const l = BLOCKS_COPY.de.station.live;
    // the empty board is still the board (prod 0.11.7's \`emptyBoard\`): the sentence stands where its rows would, under the board's lead
    expect(text(one(card, "#pcard-station-board-dep .stlive__display--empty .stpage__note"))).toBe(l.filteredNone);
    expect(text(one(card, "#pcard-station-board-dep .stpage__lead"))).toMatch(/ · ab 20:45$/u);
    expect(text(one(card, ".stlive__filter"))).toContain(l.f.stepFreeNote);
    const { card: c2 } = await pageUnder("time=60");
    expect(text(one(c2, "#pcard-station-board-dep .stpage__lead"))).toMatch(/ · ab 20:45$/u);
  });

  it("writes no form where the answer holds no choices (an API without the filters): the rows as before", async () => {
    const { card } = await pageUnder("", () => ok(boardOf({ plain: true })));
    expect(all(card, ".stlive__filter")).toHaveLength(0);
    expect(all(card, ".pcard__board")).toHaveLength(2);
    expect(all(card, ".stlive__count")).toHaveLength(0);
  });

  it("the released `BoardWindow.choices` null (the board asked without choices) is no choices: no form, the rows as before", async () => {
    const nulled = (): Env => {
      const b = boardOf();
      const data = b.data as Record<string, unknown> & { window: Record<string, unknown> };
      return { ...b, data: { ...data, window: { ...data.window, choices: null } } };
    };
    expect(boardChoicesOf(nulled().data)).toBeNull();
    const { card } = await pageUnder("", () => ok(nulled()));
    expect(all(card, ".stlive__filter")).toHaveLength(0);
    expect(all(card, ".pcard__board")).toHaveLength(2);
    expect(all(card, ".stlive__count")).toHaveLength(0);
  });

  it("says the board is unreadable, never unfiltered, when the API refuses the filters", async () => {
    const { card } = await pageUnder("issues=1", (u) => (u.searchParams.has("issues") ? problem(400, "invalid-parameter") : ok(boardOf())), "de");
    const l = BLOCKS_COPY.de.station.live;
    expect(text(one(card, "#pcard-station-board-dep .stpage__lead"))).toBe(l.boardError);
    expect(text(one(card, "#pcard-station-board-arr .stpage__lead"))).toBe(l.arrivalsError);
    expect(all(card, ".stlive__filter")).toHaveLength(0);
  });

  it("writes the form in every language from its own deck", async () => {
    for (const lang of LANGS) {
      const { card } = await pageUnder("issues=1", () => ok(boardOf()), lang);
      const l = BLOCKS_COPY[lang].station.live;
      expect(text(one(card, ".stlive__filter legend")), lang).toBe(l.filterLegend);
      expect(text(one(card, ".stlive__reset")), lang).toBe(l.f.reset);
    }
  });
});
