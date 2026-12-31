/** A key picked in the search: the point and label the API's rows give it, what counts as unknown or as failed, and the cards at that point. */
import { classesOf, type El, first, text } from "@viafrei/design/testing";
import { afterEach, describe, expect, it } from "vitest";
import type { ApiCache } from "../src/api/cache.js";
import { createApiCache } from "../src/api/cache.js";
import { pickCardsHtml, pickFuelHtml, placePointOfPickFromApi, type PickApiOptions } from "../src/blocks/place-pick.js";
import { placeFuelError, placeFuelRefused } from "../src/blocks/place-fuel.js";
import { API_BASE, createApiMock, type ApiMock } from "./api-mock.js";
import { answer, credit, NOON, words } from "./fixtures/motorway-decisions.js";

type Row = Readonly<Record<string, unknown>>;
const META = { generatedAt: NOON.toISOString(), attribution: [], notes: { condition: [], purpose: [] } };
type Call = { readonly path: string; readonly params: Row; readonly opt: Row };

/** A cache that gives one answer to every read and tells what it was asked. */
function told(reply: Row): { readonly cache: ApiCache; readonly calls: Call[] } {
  const calls: Call[] = [];
  return { calls, cache: { get: (path: string, params: Row, opt: Row) => (calls.push({ path, params, opt }), Promise.resolve(reply)) } as unknown as ApiCache };
}
const fresh = (data: unknown, meta: unknown = META): Row => ({ state: "fresh", envelope: { data, meta }, ageMs: 7 });
/** What a key stands for: its label and point, else that it is unknown or was not answered. */
const of = async (key: string, reply: Row): Promise<string> => {
  const p = await placePointOfPickFromApi(key, "de", { cache: told(reply).cache });
  return p.kind === "point" ? `${p.label} @ ${p.at}` : p.kind;
};

const AT = { location: { lat: 51.3, lon: 9.5 } };
const POINT = "@ 51.30000,9.50000";
const HALF = [{ location: { lat: 51.3 } }, { location: { lon: 9.5 } }, { location: null }];

describe("a district", () => {
  const row = (o: Row = {}): Row => ({ kind: "locality", geonameId: 123, name: "Wehlheiden", partOf: "Kassel", ...AT, ...o });
  it.each<[string, unknown, string]>([
    ["its name with its municipality", [row()], `Wehlheiden, Kassel ${POINT}`],
    ["a municipality of the same name is said once", [row({ partOf: "Wehlheiden" })], `Wehlheiden ${POINT}`],
    ["without one", [row({ partOf: null })], `Wehlheiden ${POINT}`],
    ["the row of its own number and kind, wherever it stands", [null, row({ geonameId: 9, name: "A" }), row({ kind: "city", name: "B" }), row({ name: null }), ...HALF.map((h) => row({ ...h, name: "C" })), row()], `Wehlheiden, Kassel ${POINT}`],
    ["no row of it", [row({ geonameId: 9 })], "missing"],
    ["an answer that is no list", {}, "failed"],
  ])("%s", async (_, data, said) => expect(await of("dst:123", fresh(data))).toBe(said));
  it("a read that failed is no unknown district", async () => expect(await of("dst:123", { state: "error" })).toBe("failed"));
  it("a number of nine digits is asked, a longer one names none", async () => {
    const t = told(fresh([]));
    await placePointOfPickFromApi("dst:123456789", "de", { cache: t.cache });
    expect(t.calls.map((c) => c.params["geoname_id"])).toEqual(["123456789"]);
    expect([await placePointOfPickFromApi("dst:1234567890", "de", { cache: t.cache }), t.calls.length]).toEqual([{ kind: "missing" }, 1]);
  });
});

describe("a postcode", () => {
  const row = (o: Row = {}): Row => ({ kind: "postcode", postcode: "34121", name: "Kassel", ...AT, ...o });
  it.each<[string, unknown, string]>([
    ["with its town", [row()], `34121 Kassel ${POINT}`],
    ["whose name is the code alone", [row({ name: "34121" })], `34121 ${POINT}`],
    ["without a town", [row({ name: null })], `34121 ${POINT}`],
    ["the row of its own code and kind, wherever it stands", [null, row({ postcode: "34117", name: "A" }), row({ kind: "city", name: "B" }), row({ location: null, name: "C" }), row()], `34121 Kassel ${POINT}`],
    ["no row of it", [], "missing"],
    ["an answer that is no list", {}, "failed"],
  ])("%s", async (_, data, said) => expect(await of("plz:34121", fresh(data))).toBe(said));
  it("a read that failed is no unknown code", async () => expect(await of("plz:34121", { state: "error" })).toBe("failed"));
  it("what is no key, or a code nobody has, is unknown and not asked", async () => {
    const t = told(fresh([]));
    for (const key of ["plz:3412", "plz:00000", "abc", ""]) expect(await placePointOfPickFromApi(key, "de", { cache: t.cache }), key).toEqual({ kind: "missing" });
    expect(t.calls).toEqual([]);
  });
});

describe("a point of interest", () => {
  const poi = { name: "Apotheke", town: "Kassel", ...AT };
  it("its facts are said by the clock where nobody hands a time in: an old statement names its year", async () => {
    const p = await placePointOfPickFromApi("poi:4711", "de", { cache: told(fresh({ ...poi, kind: "pharmacy", openingHours: "24/7", factsUpdatedAt: "2015-03-01T00:00:00Z" })).cache });
    expect(p.kind === "point" ? p.facts : p.kind).toContain("2015");
  });
  it("a closing time that is long past says nothing of now", async () => {
    const facts = async (o: Row): Promise<string | undefined> => {
      const p = await placePointOfPickFromApi("poi:4711", "de", { cache: told(fresh({ ...poi, kind: "pharmacy", openingHours: "24/7", ...o })).cache });
      return p.kind === "point" ? p.facts : p.kind;
    };
    expect(await facts({ openingState: "open", openUntil: "2015-03-01T10:00:00Z" })).toBe(await facts({}));
    expect(await facts({ openingState: "open", openUntil: null })).not.toBe(await facts({}));
  });
  it.each<[string, Row, string]>([
    ["its name with its town", fresh(poi), `Apotheke, Kassel ${POINT}`],
    ["a town of the same name is said once", fresh({ ...poi, town: "Apotheke" }), `Apotheke ${POINT}`],
    ["without one", fresh({ ...poi, town: null }), `Apotheke ${POINT}`],
    ["one the API does not know", { state: "not-found" }, "missing"],
    ["a read that failed", { state: "error" }, "failed"],
    ["one without a name", fresh({ ...poi, name: null, category: "amenity", kind: "atm", operator: "Sparkasse" }), `Geldautomat, Sparkasse, Kassel ${POINT}`],
    ["one without a point", fresh({ ...poi, location: null }), "failed"],
    ["an answer without its credits", fresh(poi, null), "failed"],
    ["an answer whose credits are broken", fresh(poi, { ...META, notes: null }), "failed"],
    ["an answer that is none", fresh([]), "failed"],
  ])("%s", async (_, reply, said) => expect(await of("poi:4711", reply)).toBe(said));
  it("a kept answer says how long it was kept, a current one that it is", async () => {
    const read = async (state: string) => {
      const p = await placePointOfPickFromApi("poi:4711", "de", { cache: told({ ...fresh(poi), state }).cache });
      return p.kind === "point" ? [p.read.heldMs, p.read.stale] : p.kind;
    };
    expect([await read("fresh"), await read("stale")]).toEqual([[0, false], [7, true]]);
  });
});

it("each read keeps the caller's deadline", async () => {
  for (const key of ["dst:123", "poi:4711", "plz:34121"]) {
    const t = told({ state: "error" });
    await placePointOfPickFromApi(key, "de", { cache: t.cache, timeoutMs: 321 });
    expect(t.calls.map((c) => c.opt["timeoutMs"]), key).toEqual([321]);
  }
});

describe("the cards at a picked point", () => {
  const mocks: ApiMock[] = [];
  afterEach(() => {
    for (const m of mocks.splice(0)) m.assertClean();
  });
  const world = (): PickApiOptions => {
    const m = createApiMock({ fields: ["StopBoard.slug"] });
    mocks.push(m);
    return { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), timeoutMs: 2_000 };
  };
  const offer = (family: string, shareAlike: boolean, shareAlikeOffer: string | null) => ({ ...credit(family), shareAlike, shareAlikeOffer });
  const OFFERS = [offer("osm", true, "https://offer.test/a"), offer("osm", true, "https://offer.test/a"), offer("osm", true, "http://offer.test/b"), offer("osm", true, null), offer("osm", false, "https://offer.test/c"), offer("other", true, "https://offer.test/d")];
  const PICK = { kind: "point", at: "52.53234,13.38461", label: "10115 Berlin", read: answer([], OFFERS as never) } as const;

  it("the pick's credits stand inside the cards' frame, with the one offer of the database", async () => {
    const html = (await pickCardsHtml("de", PICK, { ...world(), now: () => NOON }, false))!;
    expect(html).toMatch(/<div class="place__pick-credits">[\s\S]*<\/div><\/section>/u);
    expect(html.match(/<section class="place\b/gu)).toHaveLength(1);
    expect(html.split("</section>")).toHaveLength(html.split("<section").length);
    expect([...html.matchAll(/https?:\/\/offer\.test\/\w/gu)].map((m) => m[0])).toEqual(["https://offer.test/a"]);
    expect(words(html)).toContain("10115 Berlin");
  });
  it("none when no read answered; each read keeps the deadline", async () => {
    const t = told({ state: "error" });
    expect(await pickCardsHtml("de", PICK, { cache: t.cache, timeoutMs: 321 }, false)).toBeNull();
    expect(new Set(t.calls.map((c) => c.opt["timeoutMs"]))).toEqual(new Set([321]));
  });
  it("what the picked place states of itself stands right under its name, and nothing stands there for one that states nothing", async () => {
    // what follows the heading: its text when it is the picked place's own, else null
    const after = async (facts?: string): Promise<string | null> => {
      const html = (await pickCardsHtml("de", { ...PICK, ...(facts === undefined ? {} : { facts }) }, { ...world(), now: () => NOON }, false))!;
      const [head, next] = first(html, "section.place")!.children.filter((n): n is El => "tag" in n);
      expect(head?.tag).toBe("h2");
      return next !== undefined && classesOf(next).includes("pcard__osm") ? text(next) : null;
    };
    expect([await after("<p>Tag und Nacht</p>"), await after(""), await after()]).toEqual(["Tag und Nacht", null, null]);
  });
  it("the fuel prices only for a person: the refusal, the error, or the read with the deadline", async () => {
    const t = told({ state: "error" });
    expect(await pickFuelHtml("de", PICK.at, { cache: t.cache, timeoutMs: 321 }, false)).toBe(placeFuelRefused("de"));
    expect(t.calls).toEqual([]);
    expect(await pickFuelHtml("de", PICK.at, { cache: t.cache, timeoutMs: 321 }, true)).toBe(placeFuelError("de"));
    expect(new Set(t.calls.map((c) => c.opt["timeoutMs"]))).toEqual(new Set([321]));
  });
});
