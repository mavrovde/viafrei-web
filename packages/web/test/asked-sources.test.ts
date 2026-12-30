/**
 * Whose name a card has in view: only a source's a row or a figure in it comes from (owner 2026-12-30). A source that was
 * asked and has none is credited all the same, inside the closed line; an answer that does not say which of its sources a
 * figure is from names none of them, and a single one it is.
 */
import { all, text } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { placeLorry } from "../src/blocks/place-lorry.js";
import { footOf } from "../src/features/place/parts.js";
import { footOf as stationFoot } from "../src/features/station/card-parts.js";
import { nearbyRoadsHtml } from "../src/features/station/roads.js";
import { answerCreditsHtml } from "../src/lib/answer-html.js";
import type { AskEntry } from "../src/lib/ask.js";
import { cardSourcesRewriter } from "../src/lib/card-sources.js";
import { roadsAsk } from "../src/lib/place-asks.js";
import { overviewOf, unsaidOf } from "../src/lib/sources-line.js";
import { answer, credit, NOON } from "./fixtures/motorway-decisions.js";

const geo = (name: string) => ({ ...credit(name, `Baustellen: © ${name} 2026 — GeoNutzV`), licence: "GeoNutzV" });
const [A, B, C] = [geo("Amt A"), geo("Amt B"), geo("Amt C")];
const card = (credits: string): string => {
  const r = cardSourcesRewriter();
  return r.piece(`<article class="pcard"><p>1</p>${credits}</article>`) + r.rest();
};
const seen = (credits: string): readonly string[] => all(card(credits), ".sources__view").flatMap((x) => text(x).split(" · "));
const held = (credits: string): number => all(card(credits), ".sources__list p").length;

it("of several sources nobody told apart none is named, one alone is", () => {
  const p = '<p class="credit" lang="de">Baustellen: © Amt A 2026 — GeoNutzV</p>';
  expect([unsaidOf(0, ""), unsaidOf(1, p), unsaidOf(2, p)]).toEqual(["", p, overviewOf(p)]);
  expect([seen(p), seen(overviewOf(p))]).toEqual([["© Amt A 2026"], []]);
});

describe("a place's road answer, asked of every publisher of the country", () => {
  const read = (counts: Readonly<Record<string, number | null>>): BlockRead => answer({ counts: Object.entries(counts).map(([sourceFamily, situations]) => ({ sourceFamily, situations })), situations: [] }, ["autobahn", "koeln_baustellen", "traffic_bw"]);
  it("says as shown only whose reports it counts, in any of its three reads", () => {
    const e = roadsAsk(read({ autobahn: 2, traffic_bw: 0 }), read({}), read({ koeln_baustellen: 1 }))!;
    expect(e.projection.sources.length).toBe(3);
    expect(e.projection.shown).toHaveLength(2);
    expect(e.projection.sources).toEqual(expect.arrayContaining([...e.projection.shown!]));
    const quiet = roadsAsk(read({}), read({ autobahn: 0, koeln_baustellen: null }), read({}))!;
    expect([quiet.projection.sources.length, quiet.projection.shown]).toEqual([3, []]);
  });
  it("a count nobody is named for shows no source", () => {
    const nameless = answer({ counts: [{ situations: 3 }], situations: [] }, ["autobahn", "traffic_bw"]);
    expect(roadsAsk(nameless, nameless, nameless)!.projection.shown).toEqual([]);
  });
  const entry = (sources: readonly string[], shown?: readonly string[]): AskEntry => ({ key: "roads", tool: "check_road_status", askedAt: NOON.toISOString(), projection: { variant: "clear", values: {}, names: {}, attribution: "Baustellen: © Amt A 2026 — GeoNutzV", sources, ...(shown === undefined ? {} : { shown }) } }) as unknown as AskEntry;
  const marks = (e: AskEntry): readonly boolean[] => all(answerCreditsHtml("de", e), ".credit").map((x) => "data-overview" in x.attrs);
  it.each<[string, AskEntry, readonly boolean[]]>([
    ["said for each", entry(["dwd", "osm", "autobahn"], ["osm"]), [true, false, true]],
    ["not said, of several", entry(["dwd", "osm"]), [true, true]],
    ["not said, of one", entry(["dwd"]), [false]],
    ["one that shows nothing", entry(["dwd"], []), [true]],
    ["one line for several nobody has registered", entry(["zz", "osm"]), [true]],
    ["for one", entry(["zz"]), [false]],
  ])("marks the credits of those only asked: %s", (_, e, want) => expect(marks(e)).toEqual(want));
});

describe("the foot of a card", () => {
  const r = answer({}, [A, B, C]);
  it("names whose rows are shown; those asked beside them stand inside", () => {
    const foot = footOf("de", r, [{ sourceFamily: "Amt A" }], true, null, ["Amt B"]);
    expect([seen(foot), held(foot)]).toEqual([["© Amt A 2026"], 2]);
    // one that is both shows its row
    expect(seen(footOf("de", r, [{ sourceFamily: "Amt A" }], true, null, ["Amt A"]))).toEqual(["© Amt A 2026"]);
  });
  it("without a row nobody is named and everybody asked is held", () => {
    const foot = footOf("de", r, []);
    expect([seen(foot), held(foot)]).toEqual([[], 3]);
  });
  it("a station's: the rows' sources; without one all of the answer inside, but the only one there is", () => {
    expect([seen(stationFoot("de", r, ["Amt B"])), held(stationFoot("de", r, ["Amt B"]))]).toEqual([["© Amt B 2026"], 1]);
    expect([seen(stationFoot("de", r)), held(stationFoot("de", r))]).toEqual([[], 3]);
    expect(seen(stationFoot("de", answer({}, [A])))).toEqual(["© Amt A 2026"]);
  });
});

describe("the lorry networks of a place's road card", () => {
  const osm = { ...credit("sevas", "Lkw: Mobidrom, ODbL 1.0"), licence: "ODbL 1.0" };
  const limit = { kind: "max_height", value: 3.8, unit: "m", street: "Weg 1", distanceM: 400 };
  const network = (family: string, n: number) => ({ network: family, covered: true, groups: [{ count: n, unnamed: 0 }], restrictions: n === 0 ? [] : [limit], creditedFamilies: [family], coveredFamilies: [family], odblDatabases: [], priority: [], readDates: [] });
  const lorry = (...networks: readonly unknown[]) => placeLorry("de", answer({ lorry: { networks } }, [A, B, osm]));
  it("one that lists nothing here is asked, one that lists something is shown, also where both rest on one source", () => {
    const x = lorry(network("Amt A", 0), network("Amt B", 1));
    expect([x.foot, x.asked]).toEqual([["Amt B"], ["Amt A"]]);
    expect(seen(footOf("de", answer({}, [A, B, C]), [], true, x))).toEqual(["© Amt B 2026"]);
    const both = lorry(network("Amt A", 0), network("Amt A", 1));
    expect([both.foot, both.asked]).toEqual([["Amt A"], []]);
  });
  it("a database's own line inside its block follows the same rule", () => {
    expect(seen(lorry(network("sevas", 0)).inBlockCredits)).toEqual([]);
    expect(seen(lorry(network("sevas", 1)).inBlockCredits)).toEqual(["Mobidrom (ODbL)"]);
    expect([held(lorry(network("sevas", 0)).inBlockCredits), lorry(network("sevas", 0)).asked]).toEqual([1, []]);
  });
});

describe("the roads around a station", () => {
  const row = (family: string, m: number) => ({ id: `${family}:${String(m)}`, kind: "closure", category: "closure", road: `L ${String(m)}`, sourceFamily: family, headline: `Sperrung ${String(m)}`, description: null, distanceM: m, textLanguage: "de", alsoFrom: [], lanes: null, delayMin: null, direction: "unknown", directionText: null, validity: { from: null, until: null }, location: { lat: 50.9, lon: 6.9 } });
  const foot = (rows: readonly unknown[], o: Readonly<Record<string, unknown>> = {}): string => nearbyRoadsHtml("de", answer({ situations: rows }, [A, B, C], o), NOON).foot;
  const STATES = { meta: { statements: [{ family: "Amt B" }] } };
  it("the sources of the messages listed are named; one that only says something of its data stands inside", () => {
    expect(seen(foot([row("Amt A", 300)]))).toEqual(["© Amt A 2026"]);
    const said = foot([row("Amt A", 300)], STATES);
    expect([seen(said), held(said)]).toEqual([["© Amt A 2026"], 2]);
  });
  it("nothing listed and nothing said credits nobody; what is said stands inside alone", () => {
    expect(foot([])).toBe("");
    const said = foot([], STATES);
    expect([seen(said), held(said)]).toEqual([[], 1]);
  });
});
