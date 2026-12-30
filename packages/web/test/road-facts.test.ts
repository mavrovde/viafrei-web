/**
 * What lies on a Bundes- or Landesstraße (`getRoadFacts`, viafrei-web#358), as the road page shows it: every part the
 * answer holds and no other, each linked where the site has a page, each object under its source's line. The filling
 * stations are no part of it (`road-fuel.test.ts`).
 */
import { all, first, text, type El } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { roadFactsOf, roadFactsParts, roadLeadHtml } from "../src/blocks/road-facts.js";
import { roadPlaceOf, roadTowns, roadTownsHtml } from "../src/blocks/road-places.js";
import { metaOf } from "../src/shared/answer-meta.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { exampleOf } from "./api-mock.js";

type Json = Record<string, unknown>;
const one = (html: string, selector: string): El => all(html, selector)[0]!;
type Ex = { data: Json; meta: Json };
const credit = (family: string, name: string, domain = "roads"): Json => ({ family, domain, publisher: name, text: name, licence: "CC BY 4.0", licenceUrl: "https://licences.example/cc-by-4-0", shareAlike: false, shareAlikeOffer: null, termsUrl: null, sourceUrl: `https://${family}.example/` });
const object = (o: Json = {}): Json => ({ id: "x-1", name: "Rathaus", operator: "Stadtwerke", town: "Musterstadt", slug: "rathaus-musterstadt", lat: 50.94, lon: 6.95, distanceM: 40, sourceFamily: "charge_a", ...o });
const EMPTY: Json = { road: "B51", state: null, permanent: true, states: [], towns: [], junctionCount: 0, firstJunction: null, lastJunction: null, motorwayJunctions: [], messages: { total: 0, firstSeen: null, lastSeen: null, kinds: [] }, fuel: null, charging: null, parking: null };
const LISTS = [credit("list_a", "Straßenliste"), credit("charge_a", "Ladeliste"), credit("park_a", "Parkliste"), credit("fuel_a", "Tankliste")];
const read = (data: Json, attribution: readonly Json[] = LISTS): BlockRead => {
  const ex = exampleOf<Ex>("getRoadFacts");
  return { data: { ...EMPTY, ...data }, meta: metaOf({ ...ex.meta, attribution, notes: { condition: [], purpose: [] }, notesByFamily: { fuel_a: { condition: [], purpose: ["Nur für Verbraucher."] } } })!, heldMs: 0, stale: false };
};
const partsOf = (data: Json, lang: (typeof LIVE_LANGS)[number] = "de") => {
  return roadFactsParts(lang, "B 51", roadFactsOf(read(data))!);
};
const rowsOf = (html: string): string[] => all(html, "li").map((x) => text(x).replace(/\s+/gu, " ").trim());
const heads = (html: string): string[] => all(html, "h2").map((h) => `${h.attrs["id"] ?? ""}: ${text(h)}`);

describe("the facts of an answer", () => {
  it("is none without an answer, without an object or without its list of towns", () => {
    expect(roadFactsOf(null)).toBeNull();
    for (const data of [null, [], "x", {}, { towns: null }]) expect(roadFactsOf({ ...read({}), data })).toBeNull();
  });
  it("permanent as stated, unknown for anything but a yes or a no", () => {
    expect([true, false, null, "yes"].map((permanent) => roadFactsOf(read({ permanent }))!.permanent)).toEqual([true, false, null, null]);
  });
  it("the Länder it runs through are a road's of several, never one Land's own road's", () => {
    const states = exampleOf<Ex>("getRoadFacts").data["states"];
    expect([null, "05"].map((state) => roadFactsOf(read({ state, states }))!.lands)).toEqual([["07", "10"], []]);
  });
  it("the contract's example is read whole", () => {
    const ex = exampleOf<Ex>("getRoadFacts");
    const f = roadFactsOf({ data: ex.data, meta: metaOf(ex.meta)!, heldMs: 0, stale: false })!;
    expect(f).toMatchObject({ permanent: true, lands: ["07", "10"], junctions: { total: 3, first: "Nordkreuzung", last: "Südkreuzung" }, charging: { total: 0, nearest: [] }, parking: { total: null, nearest: [] }, messages: { total: 3, first: new Date("2026-03-27T22:00:00Z"), last: new Date("2026-03-29T23:00:00Z") } });
    expect(f.towns.map((t) => t.slug)).toEqual(["gemeinde-07", "gemeinde-10"]);
    expect(roadFactsOf(read({ towns: [{ ags: "1" }, { ags: "2", name: "Ort" }] }))!.towns).toEqual([{ ags: "2", name: "Ort", slug: null }]);
    expect(f.motorways.map((j) => j.page)).toEqual(["exit-1-sausneskamp", "exit-2-scheirlauckingen", "exit-3-gautminwerder", "exit-gautminwerder"]);
  });
});

describe("the road page's lasting parts", () => {
  it("a road with nothing has none: no head, no jump, no family", () => {
    expect(partsOf({})).toMatchObject({ html: "", jumps: [] });
    expect(partsOf({}).owed.map((a) => a.family)).toEqual(["list_a", "charge_a", "park_a", "fuel_a"]);
    // malformed parts read as nothing, and a kind with a total but no row shown has no block
    expect(partsOf({ messages: 3, charging: [], parking: { total: 4, nearest: [] }, junctionCount: "7", motorwayJunctions: {}, states: "05" }).html).toBe("");
  });

  it("the lead: the Länder in road order, the first towns, each motorway it meets once; a Land's road names its own Land", () => {
    const facts = (o: Json) => roadFactsOf(read(o))!;
    const said = facts({ states: ["05", "99", "07"], towns: [{ ags: "1", name: "Ort <A>", slug: "ort-a" }, { ags: "2", name: "Ort B" }] });
    const html = roadLeadHtml("de", null, said);
    expect(text(first(html, "p.pagelead")!)).toBe("Die Strecke führt durch diese Länder: Nordrhein-Westfalen und Rheinland-Pfalz. Orte an der Strecke: Ort <A> und Ort B.");
    expect(all(html, "a").map((a) => [a.attrs["href"], a.attrs["translate"]])).toEqual([["/de/state/nordrhein-westfalen", "no"], ["/de/state/rheinland-pfalz", "no"], ["/de/place/ort-a", "no"]]);
    expect(text(first(roadLeadHtml("de", "05", facts({ states: ["05", "07"] })), "p")!)).toBe("Die Strecke führt durch diese Länder: Nordrhein-Westfalen.");
    expect(roadLeadHtml("de", null, facts({}))).toBe("");
  });

  it("the course: the junctions with the first and the last", () => {
    const html = partsOf({ states: ["05", "99", 7, "07"], junctionCount: 12, firstJunction: "Nordkreuz <1>", lastJunction: "Südkreuz" }).html;
    expect(heads(html)).toEqual(["road-course: Verlauf der B 51"]);
    expect(all(html, "p").map(text)).toEqual(["Kreuzungen und Anschlüsse: 12 (Nordkreuz <1> – Südkreuz)"]);
    const junctions = (o: Json): string[] => all(partsOf(o).html, "p").map(text);
    expect(junctions({ junctionCount: 1, firstJunction: "Mitte", lastJunction: "Mitte" })).toEqual(["Kreuzungen und Anschlüsse: 1 (Mitte)"]);
    expect(junctions({ junctionCount: 2 })).toEqual(["Kreuzungen und Anschlüsse: 2"]);
    expect(junctions({ junctionCount: 2, lastJunction: "Ende" })).toEqual(["Kreuzungen und Anschlüsse: 2 (Ende)"]);
  });

  it("a Land's road does not name its Land again", () => {
    expect(partsOf({ state: "05", states: ["05"] }).html).toBe("");
  });

  it("motorway junctions link their exit page; an address of another shape is a name alone, a row without its road or name is none", () => {
    const j = (o: Json): Json => ({ motorway: "A1", number: "77", name: "Münster-Süd", slug: "a1/exit-77-muenster-sued", ...o });
    const p = partsOf({ motorwayJunctions: [j({}), j({ number: null, slug: "a2/exit-77-muenster-sued" }), j({ number: "78", slug: "a1/exit-77/x" }), j({ number: "79", slug: "a1" }), j({ number: "80", slug: null }), j({ number: "81", slug: "a1/Exit 77" }), j({ name: null }), j({ motorway: null }), j({ motorway: "B1" }), 5] });
    expect(heads(p.html)).toEqual(["road-motorways: Autobahnanschlüsse in der Nähe"]);
    expect(rowsOf(p.html)).toEqual(["A1 77 Münster-Süd", "A1 Münster-Süd", "A1 78 Münster-Süd", "A1 79 Münster-Süd", "A1 80 Münster-Süd", "A1 81 Münster-Süd"]);
    expect(all(p.html, "li a").map((a) => [a.attrs["href"], a.attrs["translate"]])).toEqual([["/de/autobahn/a1/exit-77-muenster-sued", "no"]]);
    // a junction without a number: its road and its name, one blank between
    expect(p.html).toContain(">A1 Münster-Süd<");
    expect(p.jumps.map((x) => [x.target, String(x.label), x.count])).toEqual([["road-motorways", "Autobahnanschlüsse in der Nähe", 6]]);
    // the first page open, the rest folded, in the page's own list
    expect(all(p.html, "ul.roadpage__facts").length).toBeGreaterThan(0);
    expect(all(p.html, "details")).toHaveLength(1);
  });

  it("charging sites: name, operator, town and map, linked to their page, under their own source's line", () => {
    const p = partsOf({ charging: { total: 9, nearest: [object(), object({ name: null }), object({ name: null, operator: null, town: null }), object({ operator: "Rathaus", slug: null, town: null }), object({ slug: "Not A Slug", operator: null })] } });
    expect(heads(p.html)).toEqual(["road-charging: Ladestationen an der B 51"]);
    expect(rowsOf(p.html)).toEqual(["Rathaus · Stadtwerke · Musterstadt · Karte", "Stadtwerke · Musterstadt · Karte", "Ladestation · Karte", "Rathaus · Karte", "Rathaus · Musterstadt · Karte"]);
    const own = all(p.html, "li a").filter((a) => (a.attrs["href"] ?? "").startsWith("/"));
    expect(own.map((a) => [a.attrs["href"], all(a, '[translate="no"]').length, text(a)])).toEqual([["/de/charging/rathaus-musterstadt", 1, "Rathaus"], ["/de/charging/rathaus-musterstadt", 1, "Stadtwerke"], ["/de/charging/rathaus-musterstadt", 0, "Ladestation"]]);
    expect(text(one(p.html, "p.roadpage__note"))).toBe("Mindestens: 9. Der Straße am nächsten:");
    const line = text(one(p.html, "footer.roadpage__src"));
    expect(line).toContain("Ladeliste");
    expect(line).not.toContain("Parkliste");
    expect(p.jumps).toMatchObject([{ target: "road-charging", count: 9 }]);
    // its source stands beside its rows, so the page's own list names the others
    expect(p.owed.map((a) => a.family)).toEqual(["list_a", "park_a", "fuel_a"]);
  });

  it("no note when every one is shown; a row whose source the answer does not credit, or that names none, is not shown", () => {
    const html = partsOf({ parking: { total: 1, nearest: [object({ sourceFamily: "park_a", slug: "p-1", operator: null, town: null }), object({ sourceFamily: "unknown" }), object({ sourceFamily: null })] } }).html;
    expect(rowsOf(html)).toEqual(["Rathaus · Karte"]);
    expect(html).not.toContain("roadpage__note");
    // a car park has no page of its own: its name is no link, whatever slug is stated
    expect(all(html, "li a").some((a) => (a.attrs["href"] ?? "").startsWith("/"))).toBe(false);
    expect(rowsOf(partsOf({ parking: { total: 1, nearest: [object({ sourceFamily: "park_a", name: null, operator: null, town: null })] } }).html)).toEqual(["Parkplatz · Karte"]);
  });

  describe("a count stands only beside every source that may be in it", () => {
    const facts = (kind: "charging" | "parking", total: number | null, family: string, ...more: readonly Json[]) => {
      const p = roadFactsParts("de", "B 51", roadFactsOf(read({ [kind]: { total, nearest: [object({ sourceFamily: family })] } }, [credit("list_a", "Straßenliste"), ...more]))!);
      return { note: all(p.html, "p.roadpage__note").map(text), line: text(one(p.html, "footer.roadpage__src")), count: p.jumps[0]!.count, owed: p.owed.map((a) => a.family) };
    };
    const charge = [credit("charge_a", "Ladeliste", "energy"), credit("charge_b", "Zweite Ladeliste", "energy")] as const;
    const park = [credit("park_a", "Parkliste", "parking"), credit("park_b", "Zweite Parkliste", "parking")] as const;
    it("charging: with another source of such objects in the answer the count is left out, in the note and in the jump", () => {
      expect(facts("charging", 9, "charge_a", charge[0])).toMatchObject({ note: ["Mindestens: 9. Der Straße am nächsten:"], count: 9 });
      for (const other of [charge[1], park[0]]) expect(facts("charging", 9, "charge_a", charge[0], other), String(other["family"])).toMatchObject({ note: [], count: null, owed: ["list_a", other["family"]] });
      expect(facts("charging", 9, "charge_a", ...charge).line).not.toContain("Zweite");
      // the rows are all there is: each one's source is credited
      expect(facts("charging", 1, "charge_a", ...charge)).toMatchObject({ note: [], count: 1 });
      expect(facts("charging", null, "charge_a", charge[0])).toMatchObject({ note: [], count: null });
    });
    it("car parks: every parking source is credited beside the count; one of energy that may be counted too leaves it out, and is not credited here", () => {
      const both = facts("parking", 9, "park_a", ...park);
      expect(both).toMatchObject({ note: ["Mindestens: 9. Der Straße am nächsten:"], count: 9, owed: ["list_a"] });
      expect(both.line).toContain("Zweite Parkliste");
      const fuel = facts("parking", 9, "park_a", ...park, credit("fuel_a", "Tankliste", "energy"));
      expect(fuel).toMatchObject({ note: [], count: null, owed: ["list_a", "fuel_a"] });
      expect(fuel.line).not.toContain("Tankliste");
    });
    it("a kind without a row credits nothing beside it: its sources stay in the page's own list", () => {
      expect(roadFactsParts("de", "B 51", roadFactsOf(read({ parking: { total: 0, nearest: [] } }, [...park]))!).owed.map((a) => a.family)).toEqual(["park_a", "park_b"]);
    });
  });

  it("filling stations are no part of the page's facts, whatever an answer holds of them", () => {
    const p = partsOf({ fuel: { total: 1, nearest: [object({ sourceFamily: "fuel_a", name: "Tank 1", slug: "tank-1" })] } });
    expect([p.html, p.jumps]).toEqual(["", []]);
  });

  it("the stored messages: how many, from when to when, and of which kinds, equal words added up", () => {
    const messages = (o: Json): string[] => all(partsOf({ messages: { total: 7, firstSeen: null, lastSeen: null, kinds: [], ...o } }).html, "p").map(text);
    expect(messages({ firstSeen: "2026-03-27T23:30:00Z", lastSeen: "2026-06-29T12:00:00Z", kinds: [{ kind: "roadworks", total: 3 }, { kind: "new_kind", total: 1 }, { total: 2 }, { kind: "accident", total: 0 }, { kind: "closure" }] })).toEqual([
      "Gespeichert: 7 (28. März 2026 – 29. Juni 2026) · Baustelle: 3 · Meldung: 3",
    ]);
    expect(messages({ firstSeen: "2026-03-27T10:00:00Z", lastSeen: "2026-03-27T12:00:00Z" })).toEqual(["Gespeichert: 7 (27. März 2026)"]);
    expect(messages({})).toEqual(["Gespeichert: 7"]);
    expect(messages({ total: 0 })).toEqual([]);
    expect(partsOf({ messages: { total: 1, kinds: [] } }).jumps).toEqual([]);
    expect(heads(partsOf({ messages: { total: 1, kinds: [] } }).html)).toEqual(["road-messages: Bisherige Meldungen"]);
  });

  it.each(LIVE_LANGS)("%s: every part in the page's language, no placeholder left", (lang) => {
    const near = (family: string): Json => ({ total: 9, nearest: [object({ sourceFamily: family })] });
    const html = partsOf({ states: ["05"], junctionCount: 1, motorwayJunctions: [{ motorway: "A1", number: null, name: "X", slug: null }], charging: near("charge_a"), parking: near("park_a"), messages: { total: 2, kinds: [] } }, lang).html;
    expect(all(html, "h2").map((h) => h.attrs["id"])).toEqual(["road-course", "road-motorways", "road-charging", "road-parking", "road-messages"]);
    expect(html).not.toMatch(/undefined|null|\{[a-z]+\}/u);
  });
});

describe("the towns of a road page", () => {
  const town = (ags: string, slug: string | null = null) => ({ ags, name: `Ort ${ags}`, slug });
  it("reads a Gemeinde with its key and name; a slug of another shape is none", () => {
    expect(roadPlaceOf({ ags: "1", name: "Köln", slug: "koeln" })).toEqual({ ags: "1", name: "Köln", slug: "koeln" });
    expect(roadPlaceOf({ ags: "1", name: "Köln", slug: "Not A Slug" })).toEqual({ ags: "1", name: "Köln", slug: null });
    expect(roadPlaceOf({ ags: "1", name: "Köln" })).toEqual({ ags: "1", name: "Köln", slug: null });
    for (const v of [null, "x", { ags: "1" }, { name: "Köln" }]) expect(roadPlaceOf(v)).toBeNull();
  });
  it("the road's towns first in road order, then those only a report lies in, each once", () => {
    expect(roadTowns([town("3"), town("1"), town("3")], [town("1"), town("2")]).map((t) => t.ags)).toEqual(["3", "1", "2"]);
  });
  it("lists them under the road's head, linked where a page exists, the first page open; none, no head", () => {
    expect(roadTownsHtml("de", "B 51", [])).toBe("");
    const html = roadTownsHtml("de", "B 51", [town("1", "ort-1"), town("2"), ...["3", "4", "5", "6"].map((a) => town(a))]);
    expect(heads(html)).toEqual(["road-places: Orte an der B 51"]);
    expect(rowsOf(html)).toEqual(["1", "2", "3", "4", "5", "6"].map((a) => `Ort ${a}`));
    expect(all(html, "li a").map((a) => [a.attrs["href"], a.attrs["translate"]])).toEqual([["/de/place/ort-1", "no"]]);
    expect(all(html, "ul.roadpage__places").length).toBeGreaterThan(0);
    expect(all(html, "details")).toHaveLength(1);
  });
});
