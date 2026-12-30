/**
 * Whose name a card has in view: only a source's a row or a figure in it comes from (owner 2026-12-30). A source that was
 * asked and has none is credited all the same, inside the closed line. Where an answer does not say which of its sources a
 * figure is from, those are named whose licence class asks for the name; a single one it is.
 */
import { all, type El, first, text } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import { type BlockRead, creditedFamilies, statedFamilies } from "../src/blocks/common.js";
import { placeLorry } from "../src/blocks/place-lorry.js";
import { footOf } from "../src/features/place/parts.js";
import { askedFoot, footOf as stationFoot } from "../src/features/station/card-parts.js";
import { nearbyRoadsHtml } from "../src/features/station/roads.js";
import { answerCreditsHtml } from "../src/lib/answer-html.js";
import type { AskEntry } from "../src/lib/ask.js";
import { cardSourcesRewriter } from "../src/lib/card-sources.js";
import { cardRefreshRoute } from "../src/lib/card-refresh.js";
import { pageRewriter } from "../src/lib/html-stream.js";
import { slugCardsFromApi } from "../src/lib/place-api.js";
import { creditLinesFor, creditsFor } from "../src/shared/answer-credits.js";
import { API_BASE, createApiMock, snapshotOf } from "./api-mock.js";
import { roadsAsk } from "../src/lib/place-asks.js";
import { namesSource, oneOfThem, overviewOf, unsaidOf } from "../src/lib/sources-line.js";
import { answer, credit, NOON } from "./fixtures/motorway-decisions.js";

const geo = (name: string) => ({ ...credit(name, `Baustellen: © ${name} 2026 — GeoNutzV`), licence: "GeoNutzV" });
const [A, B, C] = [geo("Amt A"), geo("Amt B"), geo("Amt C")];
const card = (credits: string): string => {
  const r = cardSourcesRewriter();
  return r.piece(`<article class="pcard"><p>1</p>${credits}</article>`) + r.rest();
};
const seen = (credits: string): readonly string[] => all(card(credits), ".sources__view").flatMap((x) => text(x).split(" · "));
const held = (credits: string): number => all(card(credits), ".sources__list p").length;

it("a source is shown, one of several nobody told apart, or only asked", () => {
  const p = '<p class="credit" lang="de">Baustellen: © Amt A 2026 — GeoNutzV</p>';
  expect([unsaidOf(0, ""), unsaidOf(1, p), unsaidOf(2, p)]).toEqual(["", p, oneOfThem(p)]);
  expect([seen(p), seen(overviewOf(p)), seen(oneOfThem(p))]).toEqual([["© Amt A 2026"], [], ["© Amt A 2026"]]);
  const inside = p.replace("© Amt A 2026 — GeoNutzV", "Amt A, CC BY 4.0");
  expect(seen(oneOfThem(inside))).toEqual([]);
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
  const marks = (e: AskEntry): readonly boolean[] => all(answerCreditsHtml("de", e), ".credit").map((x) => "data-overview" in x.attrs || "data-unsaid" in x.attrs);
  it.each<[string, AskEntry, readonly boolean[]]>([
    ["said for each", entry(["dwd", "osm", "autobahn"], ["osm"]), [true, false, true]],
    ["not said, of several", entry(["dwd", "osm"]), [true, true]],
    ["not said, of one", entry(["dwd"]), [false]],
    ["one that shows nothing", entry(["dwd"], []), [true]],
    ["one line for several nobody has registered", entry(["zz", "osm"]), [true]],
    ["for one", entry(["zz"]), [false]],
  ])("marks the credits of those only asked: %s", (_, e, want) => expect(marks(e)).toEqual(want));
});

/** The very fault of 30 December: a road card with one report, and thirteen sources that only say something of their data here. */
describe("a place's road card, as served and as read anew", () => {
  const STATING = Array.from({ length: 13 }, (_, i) => `amt_${String.fromCharCode(97 + i)}`);
  const NAME = (f: string): string => `Amt ${f.slice(-1).toUpperCase()}`;
  const NOW = new Date("2026-12-01T18:45:00Z");
  const roads = (families: readonly string[], rows: readonly string[]) => () => {
    const s = structuredClone(snapshotOf<{ data: { situations: object[] }; meta: { attribution: object[] } }>("listRoadConditions")!);
    const attribution = families.map((f) => ({ ...s.meta.attribution[0], family: f, publisher: NAME(f), text: `Baustellen: © ${NAME(f)} 2026 — GeoNutzV`, licence: "GeoNutzV" }));
    const freshness = families.map((family) => ({ family, dataAsOf: "2026-12-01T10:00:00Z", lastCheckedAt: "2026-12-01T10:00:00Z", ageS: 9999, staleAfterS: 900, stale: true }));
    const statements = STATING.map((family) => ({ family, text: "Kein Eintrag heißt nicht freie Fahrt.", textLanguage: "de", area: "05315000" }));
    const row = { ...s.data.situations[0], alsoFrom: [], road: "B2" };
    return { status: 200, body: { ...s, data: { ...s.data, situations: rows.map((sourceFamily, i) => ({ ...row, id: `r:${String(i)}`, sourceFamily })) }, meta: { ...s.meta, attribution, freshness, statements, notesByFamily: {}, notes: { condition: [], purpose: [] }, around: {} } } };
  };
  const both = async (families: readonly string[], rows: readonly string[]) => {
    const m = createApiMock({ fields: "all", respond: { listRoadConditions: roads(families, rows) } });
    const o = { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), timeoutMs: 10_000, now: () => NOW };
    const page = await slugCardsFromApi("de", "koeln", o);
    if (page.kind !== "place") throw new Error(page.kind);
    const served = pageRewriter({ before: (x) => x, after: (x) => x });
    const whole = served.push(`<!doctype html><html lang="de"><body><main>${page.place.html}</main></body></html>`) + served.end();
    const anew = pageRewriter({ before: (x) => x, after: (x) => x });
    const part = anew.push(await (await cardRefreshRoute(new Request("https://viafrei.de/fragment/card?place=koeln&card=roads&lang=de"), o)).text()) + anew.end();
    return [first(whole, "#pcard-roads")!, first(part, "#pcard-roads")!] as const;
  };
  const names = (x: El): readonly string[] => all(x, ".sources__view").flatMap((v) => text(v).split(" · "));
  const openText = (x: El): string => all(x, "p, li").filter((p) => !all(x, ".sources__line").some((l) => all(l, "p, li").includes(p))).map((p) => text(p)).join("\n");
  it("one report of one source: that one is named, the other thirteen stand inside, old or not", async () => {
    for (const x of await both(["amt_z", ...STATING], ["amt_z"])) {
      expect(names(x)).toEqual(["© Amt Z 2026"]);
      expect(all(x, ".sources__list .credit").filter((p) => text(p).includes("GeoNutzV"))).toHaveLength(14);
      expect(all(x, "p.fresh--stale")).toHaveLength(1);
      expect(openText(x)).not.toMatch(/Amt [A-Z]\b/u);
    }
  });
  it("no report: nobody is named, and the line on old data claims no time", async () => {
    for (const x of await both(STATING, [])) {
      expect(names(x)).toEqual([]);
      expect(all(x, "p.fresh--stale").map((p) => all(p, "time").length)).toEqual([0]);
      expect(openText(x)).not.toMatch(/Amt [A-Z]\b/u);
    }
  });
});

describe("a reading whose source no row names", () => {
  it("its possible sources stand inside, beside the name of the row's own", () => {
    const site = (o: object) => ({ sourceFamily: "Amt A", chargePoints: [{ availability: { state: "free" } }], ...o });
    const r = answer([site({})], [A, credit("Amt B"), { ...credit("Amt C"), licence: "lizenzfrei (conditionForUse)" }].map((a) => ({ ...a, domain: "energy" })));
    const foot = footOf("de", r, [site({})]);
    expect([seen(foot), held(foot)]).toEqual([["© Amt A 2026"], 3]);
    const families = creditedFamilies(r, [site({})]);
    expect([...families].sort()).toEqual(["Amt A", "Amt B", "Amt C"]);
    for (const credits of [creditsFor("de", r, families, statedFamilies([site({})])), creditLinesFor("de", r, families, statedFamilies([site({})])), stationFoot("de", r, ["Amt A"], families)]) expect([seen(credits), held(credits)]).toEqual([["© Amt A 2026"], 3]);
  });
});

it("a caution on one of several sources counts for the figure, on one that was only asked it does not", () => {
  const p = '<p class="credit" lang="de" data-lic="CC BY 4.0">Daten: Amt A, CC BY 4.0 <span class="credit__note" lang="de">Ungeprüfte Punktmessungen.</span></p><p class="credit" lang="de" data-lic="CC BY 4.0">Daten: Amt B, CC BY 4.0</p>';
  expect([p, unsaidOf(2, p), overviewOf(p), overviewOf(unsaidOf(2, p))].map(namesSource)).toEqual([true, true, false, false]);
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
  it("a station's: the rows' sources; without one every one of the answer whose class asks for it", () => {
    expect([seen(stationFoot("de", r, ["Amt B"])), held(stationFoot("de", r, ["Amt B"]))]).toEqual([["© Amt B 2026"], 1]);
    expect([seen(stationFoot("de", r)).length, held(stationFoot("de", r))]).toEqual([3, 3]);
    expect([seen(askedFoot("de", r)), held(askedFoot("de", r))]).toEqual([[], 3]);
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
