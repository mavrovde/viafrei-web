/** What the site search decides (`src/features/search`), apart from the markup. Every row is SYNTHETIC. */
import { describe, expect, it } from "vitest";
import { all, text } from "@viafrei/design/testing";
import type { BlockRead } from "../src/blocks/common.js";
import { deadlineOf, groupsOf } from "../src/features/search/api-search.js";
import { familiesOf } from "../src/features/search/credits.js";
import { attributed, byScore, distinct, shownOf, type SourcedHit } from "../src/features/search/hit.js";
import { firstPointOf } from "../src/features/search/junctions.js";
import { type SearchAsk, wants } from "../src/features/search/kinds.js";
import { RESULTS_PER_PAGE, SEARCH_RESULTS_DEADLINE_MS, SEARCH_SUGGEST_DEADLINE_MS, SUGGEST_PER_KIND } from "../src/features/search/limits.js";
import { pageAskOf } from "../src/features/search/page.js";
import { placeAsks, rankPlaces } from "../src/features/search/place-list.js";
import { renderResults } from "../src/features/search/print.js";
import type { SearchApi } from "../src/features/search/store.js";

const read = (families: readonly string[]): BlockRead => ({ data: null, meta: { attribution: families.map((family) => ({ family })) }, heldMs: 0, stale: false }) as unknown as BlockRead;
const REG = read(["reg"]);
const hit = (kind: SourcedHit["kind"], name: string, score: SourcedHit["score"], more: Partial<SourcedHit> = {}): SourcedHit => ({ kind, name, where: [], href: `/${kind}/${name}`, score, family: "reg", read: REG, ...more });
const SUGGEST: SearchAsk = { mode: "suggest" };
const page = (kind: Extract<SearchAsk, { mode: "page" }>["kind"], n = 1): SearchAsk => ({ mode: "page", kind, page: n });

describe("what is asked", () => {
  it("the address names a known kind and a page; anything else is every kind's first", () => {
    expect(pageAskOf(new URLSearchParams("kind=station&page=3"))).toEqual(page("station", 3));
    for (const bad of ["", "kind=bogus&page=0", "kind=&page=x", "page=1000"]) expect(pageAskOf(new URLSearchParams(bad)), bad).toEqual(page(null));
  });

  it("a box and a page of every kind want them all, a kind's page its own", () => {
    expect([SUGGEST, page(null), page("road"), page("poi")].map((a) => wants(a, "road"))).toEqual([true, true, true, false]);
  });

  it("a box waits less than a page; a given deadline holds for both", () => {
    const api = {} as SearchApi;
    expect([deadlineOf(SUGGEST, api), deadlineOf(page(null), api), deadlineOf(page(null), { ...api, deadlineMs: 7 })]).toEqual([SEARCH_SUGGEST_DEADLINE_MS, SEARCH_RESULTS_DEADLINE_MS, 7]);
  });

  it("the place list asks districts from three letters, addresses for a text with a number, a postcode for five digits alone", () => {
    const asked = (text: string): string => Object.entries(placeAsks(text)).filter(([, v]) => v).map(([k]) => k).join(" ");
    expect(["Kö", "Köln", "Domkloster 4", "A3", "50667", " 50667 ", "5066"].map(asked)).toEqual(["", "districts", "districts addresses", "", "addresses postcode", "addresses postcode", ""]);
  });
});

describe("the hits", () => {
  const many = Array.from({ length: RESULTS_PER_PAGE + 3 }, (_, i) => i);

  it("a box shows the first few, a page its own twenty", () => {
    expect(shownOf(many, SUGGEST)).toEqual(many.slice(0, SUGGEST_PER_KIND));
    expect(shownOf(many, page("station", 2))).toEqual(many.slice(RESULTS_PER_PAGE));
    expect(shownOf(many, page("station", 0))).toHaveLength(RESULTS_PER_PAGE);
    expect(shownOf(many, page("station", 9))).toEqual([]);
  });

  it("an address is listed once, its first hit kept; the better match first, then by name", () => {
    const twice = [hit("place", "b", 2), hit("place", "a", 2), hit("place", "b", 3), hit("place", "c", 3)];
    expect(distinct(twice).map((h) => [h.name, h.score])).toEqual([["b", 2], ["a", 2], ["c", 3]]);
    expect([...twice].sort(byScore).map((h) => h.name)).toEqual(["b", "c", "a", "b"]);
  });

  it("a name is given only with its credit; a road's number needs none", () => {
    expect([hit("place", "x", 3), hit("place", "x", 3, { family: "gone" }), hit("road", "B 5", 3, { family: null, read: null })].map(attributed)).toEqual([true, false, true]);
  });

  it("a read owes the credits of the hits it gave, and the offer of the families a computed row came from", () => {
    const other = read(["osm"]);
    const f = familiesOf([hit("place", "x", 3), hit("area", "50667", 3, { family: "osm", read: other, derived: true }), hit("area", "y", 3, { family: null })], other);
    expect([[...f.named], [...f.derived]]).toEqual([["osm"], ["osm"]]);
    expect([...familiesOf([hit("place", "x", 3)], REG).derived]).toEqual([]);
  });

  it("the place named after a motorway is the answer's first with a position", () => {
    expect(firstPointOf({ ...REG, data: [{ location: { lat: 48.5, lon: 11.5 } }] })).toEqual({ lat: 48.5, lon: 11.5 });
    for (const data of [null, [], [{}], [{ location: { lat: 48.5 } }]]) expect(firstPointOf({ ...REG, data })).toBeNull();
    expect(firstPointOf(null)).toBeNull();
  });
});

describe("the groups", () => {
  it("a late source leaves out its kinds and says them, a part that failed its own; only the kinds wanted", () => {
    const answers = [
      { kinds: ["motorway"], found: { motorway: [hit("motorway", "A3", 3), hit("motorway", "A30", 2)] } },
      { kinds: ["road"], found: { road: [] } },
      { kinds: ["station"], found: null },
      { kinds: ["place", "area", "poi"], found: { place: [hit("place", "Köln", 3, { family: "gone" })], missing: ["poi"] } },
    ] as const;
    const all = groupsOf(answers, SUGGEST);
    expect(all.groups.map((g) => [g.kind, g.best, g.total])).toEqual([["motorway", 3, 2]]);
    expect(all.partial).toEqual(["station", "poi"]);
    expect(groupsOf(answers, page("poi"))).toEqual({ groups: [], partial: ["poi"] });
  });
});

describe("a kind with more hits than a box shows", () => {
  it("ranks by the best of those shown, so a hidden one lifts no group", () => {
    const found = [...Array.from({ length: SUGGEST_PER_KIND }, (_, i) => hit("station", `s${String(i)}`, 1)), hit("station", "exact", 3)];
    const best = (ask: SearchAsk): readonly number[] => groupsOf([{ kinds: ["station"], found: { station: found } }], ask).groups.map((g) => g.best);
    expect([best(SUGGEST), best(page(null))]).toEqual([[1], [3]]);
  });
});

describe("a name from outside", () => {
  it("is printed escaped, in its name and beside it, in the box and on the page", () => {
    const bad = `<b>"&'`;
    const groups = [{ kind: "station" as const, best: 3, total: 1, hits: [hit("station", bad, 3, { where: [bad], href: "/de/station/x" })] }];
    for (const ask of [SUGGEST, page(null)]) {
      const html = renderResults("de", "x", { groups, partial: [], credits: "" }, ask);
      expect([...all(html, ".place-opt__name"), ...all(html, ".place-opt__where [translate]")].map(text), ask.mode).toEqual([bad, bad]);
      expect(all(html, "b")).toEqual([]);
    }
  });
});

describe("the place list's one order", () => {
  const none = { addresses: [], towns: [], postcodes: [], districts: [], pois: [] };
  const names = (found: Partial<Parameters<typeof rankPlaces>[0]>, oneWord = true): string[] => rankPlaces({ ...none, ...found }, oneWord).map((h) => h.name);

  it("an address, the Gemeinde named so, what else is named so, what begins so, the rest", () => {
    const towns = [hit("place", "Bad X", 1), hit("place", "Xhausen", 2), hit("place", "X", 3)];
    expect(names({ towns, addresses: [hit("area", "X 4", 2)], postcodes: [hit("area", "50667 X", 3)], districts: [hit("area", "X, Y", 3), hit("area", "X-Nord, Y", 2)] })).toEqual(["X 4", "X", "50667 X", "X, Y", "X-Nord, Y", "Xhausen", "Bad X"]);
  });

  it("a postcode is not offered beside an address at it", () => {
    const at = { href: "/de?at=plz:50667" };
    expect(names({ addresses: [hit("area", "Domkloster 4", 1, at)], postcodes: [hit("area", "50667 Köln", 3, at)] })).toEqual(["Domkloster 4"]);
  });

  it("a point of interest: for one word only by its exact name, never beside the Gemeinde of that name, and before the rest only while no Gemeinde begins so", () => {
    const pois = [hit("poi", "Dom Imbiss", 2), hit("poi", "Dom", 3)];
    expect(names({ pois })).toEqual(["Dom"]);
    expect(names({ pois }, false)).toEqual(["Dom", "Dom Imbiss"]);
    expect(names({ pois, towns: [hit("place", "Dom", 3)] })).toEqual(["Dom"]);
    const begun = [hit("place", "Alt Dom", 1), hit("place", "Domburg", 2)];
    expect(names({ pois, towns: begun })).toEqual(["Domburg", "Dom", "Alt Dom"]);
  });

  it("eight at most", () => {
    expect(names({ towns: Array.from({ length: 12 }, (_, i) => hit("place", `T${String(i)}`, 2)) })).toHaveLength(8);
  });
});
