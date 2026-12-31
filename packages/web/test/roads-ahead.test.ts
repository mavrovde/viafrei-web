/** The road messages over the day ahead: what holds now is listed first and alone counted; what is still to come says when it begins. */
import { all, text } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import type { ApiCache } from "../src/api/cache.js";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { placeFirstHtml } from "../src/blocks/place-cards.js";
import { readPlaceCards } from "../src/features/place/reads.js";
import { listedRoadSituations } from "../src/features/place/road-rows.js";
import { kindsListedOnly, ROADS, roadCounts } from "../src/features/place/roads.js";
import type { Situation } from "../src/features/situation/situation.js";
import { greenText } from "../src/features/situation/lamp.js";
import { nearbyRoadsHtml, reportsNear, roadsAheadOnly } from "../src/features/station/roads.js";
import { answer, hours, NOON, words } from "./fixtures/motorway-decisions.js";

type Own = Readonly<Record<string, unknown>>;
const AT = { lat: 51, lon: 7 };
let n = 0;
/** A message `m` metres north of the point, in force for a day unless it begins `from` hours from now. */
const row = (m: number, kind: string, from = -24, o: Own = {}): Situation =>
  ({ id: `s${String(++n)}`, eventKey: null, kind, blocked: false, closureScope: null, lanes: null, delayMin: null, road: `L ${String(n)}`, headline: `Meldung ${String(m)}`, headlineBy: "publisher", textLanguage: "de", description: null, direction: "unknown", directionText: null, position: null, sourceFamily: "land_messages", distanceM: m, location: { lat: AT.lat + m / 111_200, lon: AT.lon }, validity: { from: hours(from), until: hours(72) }, ...o }) as unknown as Situation;
const read = (...situations: readonly Situation[]): BlockRead => answer({ situations, lamp: "green", lampReasons: [] }, ["land_messages"]);
const card = (...rows: readonly Situation[]): string => words(ROADS.view({ roads: read(...rows), at: AT } as never, { lang: "de", now: NOON, fold: false, slug: null } as never)!.body);
const SOON = 5;

describe("the card of a town", () => {
  it("lists what holds now first, though what is to come lies nearer, and never hides it", () => {
    const [near, nearer, far] = [row(300, "roadworks", SOON), row(200, "closure", SOON), row(4000, "roadworks")];
    expect(listedRoadSituations([near, nearer, far], AT, NOON)).toEqual([far, nearer, near]);
    expect(listedRoadSituations([near, row(1, "roadworks"), row(2, "closure"), row(3, "roadworks")], AT, NOON).map((s) => (s as unknown as { distanceM: number }).distanceM)).toEqual([1, 2, 3]);
  });
  it("counts what holds now alone, and does not say that a kind it lists is missing", () => {
    const rows = [row(1, "roadworks"), row(2, "roadworks", SOON), row(3, "closure", SOON), row(4, "jam", SOON), row(5, "accident")];
    expect([roadCounts(rows, NOON), kindsListedOnly(rows, NOON)]).toEqual([{ closures: 0, jams: 1, roadworks: 1 }, ["roadworks", "closures", "jams"]]);
    const said = card(row(1, "roadworks"), row(3, "closure", SOON));
    expect(said).toMatch(/1 Baustelle im Umkreis .*; keine Staus oder Unfälle/u);
    expect(said).not.toMatch(/keine Sperrung/u);
  });
  it("with nothing but what is to come says that nothing in force is reported, and each row when it begins", () => {
    const said = card(row(1, "roadworks", SOON));
    expect(said).toContain("nichts in Kraft gemeldet");
    expect(said).toMatch(/Fr\., .*17:00 .* · beginnt in 5 Stunden|beginnt in 5 Stunden/u);
    expect(said).not.toMatch(/läuft jetzt|1 Baustelle/u);
  });
  it("asks for the day ahead", async () => {
    const asked: Own[] = [];
    const cache = { get: (path: string, q: Own) => (path === "/v1/road-conditions" && asked.push(q), Promise.resolve({ state: "error", why: "given-up" })) } as unknown as ApiCache;
    await readPlaceCards(cache, "de", "51,7", {}, [ROADS]);
    expect(asked).toEqual([{ at: "51,7", radius_m: 5000, limit: 20, horizon_days: 1 }]);
  });
});

describe("the first block of a town", () => {
  const items = (...rows: readonly Situation[]): string => words(placeFirstHtml("de", '<i class="ampel--green">', undefined, read(...rows), [], NOON, AT));
  it("names what holds now; what is to come only where nothing holds, with its start", () => {
    const both = items(row(1, "closure", SOON, { road: "L 900" }), row(2, "roadworks", -24, { road: "L 901" }));
    expect([both.includes("L 901"), both.includes("L 900")]).toEqual([true, false]);
    const ahead = items(row(1, "roadworks", SOON, { road: "L 900" }));
    expect(ahead).toMatch(/L 900.* ab .*17:00/u);
    expect(ahead).toContain("nichts in Kraft gemeldet");
  });
});

describe("the roads around a station", () => {
  const rows = [row(100, "roadworks", SOON, { road: "L 900" }), row(500, "roadworks", -24, { road: "L 901" }), row(550, "closure", SOON, { road: "L 902" })];
  it("counts what holds now, lists all, and calls for attention by the first alone", () => {
    expect(reportsNear(read(...rows), NOON, AT)).toMatchObject({ closures: 0, roadworks: 1 });
    const block = nearbyRoadsHtml("de", read(...rows), NOON, AT);
    expect([block.count, all(block.html, "li").length]).toEqual([1, 3]);
    expect(all(block.html, "li").filter((x) => /beginnt in 5 Stunden/u.test(text(x)))).toHaveLength(2);
    expect([rows, rows.slice(0, 1), []].map((x) => roadsAheadOnly(read(...x), NOON, AT))).toEqual([false, true, false]);
    const ahead = nearbyRoadsHtml("de", read(rows[0]!), NOON, AT);
    expect([ahead.count, ahead.foot === "", ahead.html.includes("beginnt in 5 Stunden")]).toEqual([0, false, true]);
  });
});

it("a green lamp over a list with a message to come says that nothing in force is reported", () => {
  const c = BLOCKS_COPY.de.mw.ampel;
  expect([greenText("de", [], NOON), greenText("de", [row(1, "roadworks")], NOON), greenText("de", [row(1, "roadworks", SOON)], NOON)]).toEqual([c.green, c.green, c.greenListed]);
});
