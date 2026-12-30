/**
 * Which date stands with a static list (viafrei-web, the lists of road context and parking): the publisher's own where the
 * answer states one (`providerUpdatedAt`), and beside it the day we read the list (`lastReadAt`), each in words that say
 * whose it is. SYNTHETIC rows.
 */
import { describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import type { BlockRead } from "../src/blocks/common.js";
import { listDates, statedDay } from "../src/blocks/context-block.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { renderPlaceCards } from "../src/features/place/set.js";
import type { PlaceCardReads } from "../src/features/place/reads.js";
import { placeLorry } from "../src/blocks/place-lorry.js";
import { roadContextHtml } from "../src/blocks/road-context.js";
import { calendarDay } from "../src/lib/dates.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { snapshotOf } from "./api-mock.js";
import { answer, frankfurtContext, hamburgContext, hamburgTraffic, karlsruheContext, type Answer } from "./city-answers.js";
import { cityTrafficHtml } from "../src/blocks/city-traffic.js";

const NOW = new Date("2026-12-25T09:00:00Z");
type Json = Record<string, unknown>;
const blockRead = (a: { readonly data: unknown; readonly meta: unknown }): BlockRead => ({ data: a.data, meta: { notesByFamily: {}, warnings: [], ...(a.meta as object) } as unknown as BlockRead["meta"], heldMs: 0, stale: false });
const cap = (lang: Lang, t: string): string => `${t.charAt(0).toLocaleUpperCase(lang)}${t.slice(1)}`;
const readOn = (lang: Lang, day: string): string => cap(lang, fill(BLOCKS_COPY[lang].place.city.readOn, { t: calendarDay(day, lang) }));
const stated = (lang: Lang, day: string): string => fill(BLOCKS_COPY[lang].place.city.stated, { t: calendarDay(day, lang) });
const notes = (html: string): readonly string[] => all(html, "p.pcard__note").map(text);

describe("the dates of a list, and which date is whose", () => {
  const row = (own: Json): Json => ({ publishedSeenAt: "2026-12-20T10:00:00Z", lastReadAt: "2026-12-24T10:00:00Z", providerUpdatedAt: null, facts: null, ...own });
  const APRIL = { providerUpdatedAt: "2024-04-28T22:00:00Z" };
  const MAY = { providerUpdatedAt: "2026-05-27T09:00:00Z" };
  it("the publisher states none: the day of our oldest read alone, in Berlin", () => {
    const of = (...reads: readonly string[]) => listDates("de", reads.map((lastReadAt) => row({ lastReadAt })));
    expect(notes(of("2026-12-24T23:30:00Z", "2026-12-25T08:00:00Z").line)).toEqual(["Liste gelesen am 25. Dezember 2026"]);
    expect(notes(listDates("en", [row({}), row({ lastReadAt: "2026-12-23T10:00:00Z" })]).line)).toEqual(["List read on 23 December 2026"]);
    expect(of("2026-12-24T23:30:00Z").row(row({}))).toBe("");
  });
  it("an answer of an older API: its only instant is a read of ours, and `facts.data_of` the publisher's day", () => {
    const old = { publishedSeenAt: "2026-12-20T10:00:00Z", facts: { data_of: "2024-04-29" } };
    expect(notes(listDates("de", [old]).line)).toEqual(["Stand laut Herausgeber: 29. April 2024 · Liste gelesen am 20. Dezember 2026"]);
    expect(notes(listDates("de", [{ ...old, facts: { data_of: "2024-02-31" } }]).line), "no such day").toEqual(["Liste gelesen am 20. Dezember 2026"]);
    expect(statedDay({ ...old, ...MAY }), "the publisher's instant before the fact").toBe("2026-05-27");
  });
  it.each(["0001-01-01T00:00:00Z", "9999-12-31T23:59:59Z", "2026-12-24T23:00:00Z"])("%s is no publisher's day: a placeholder, or after the day we read the entry", (providerUpdatedAt) => {
    const dates = listDates("de", [row({ providerUpdatedAt }), row(APRIL)]);
    expect(dates.row(row({ providerUpdatedAt }))).toBe("");
    expect(notes(listDates("de", [row({ providerUpdatedAt })]).line)).toEqual(["Liste gelesen am 24. Dezember 2026"]);
  });
  it("the day we read the entry may be the publisher's day; `facts.data_of` is held to the same rule", () => {
    expect(statedDay(row({ providerUpdatedAt: "2026-12-24T22:59:59Z" }))).toBe("2026-12-24");
    expect(statedDay(row({ facts: { data_of: "2026-12-24" } }))).toBe("2026-12-24");
    expect(statedDay(row({ facts: { data_of: "2026-12-25" } }))).toBeNull();
  });
  const PLACEHOLDERS = ["0001-01-01T00:00:00Z", "0000-06-01T00:00:00Z", "-002026-06-01T00:00:00Z", "9999-12-31T00:00:00Z", "9999-12-31T23:59:59Z", "+275760-09-13T00:00:00Z"];
  it.each(PLACEHOLDERS)("%s states nothing, whether or not we know the day we read the entry", (at) => {
    for (const read of [{ publishedSeenAt: null }, { lastReadAt: "2026-12-24T10:00:00Z" }]) {
      expect(statedDay({ ...read, providerUpdatedAt: at })).toBeNull();
      expect(statedDay({ ...read, facts: { data_of: at.slice(0, at.indexOf("T")) } })).toBeNull();
      expect(statedDay({ ...read, providerUpdatedAt: at, facts: { data_of: "2024-04-29" } }), "the fact is asked next").toBe("2024-04-29");
    }
  });
  it("an instant after the day we read the entry leaves the word to `facts.data_of`; a year beside a placeholder is one", () => {
    expect(statedDay(row({ providerUpdatedAt: "2027-01-01T00:00:00Z", facts: { data_of: "2024-04-29" } }))).toBe("2024-04-29");
    expect(statedDay({ facts: { data_of: "9998-12-31" } })).toBe("9998-12-31");
    expect(statedDay({ facts: { data_of: 20240429 } })).toBeNull();
  });
  it.each(PLACEHOLDERS)("%s is no day we read an entry", (at) => {
    expect(listDates("de", [{ lastReadAt: at, publishedSeenAt: at }]).line).toBe("");
    expect(notes(listDates("de", [{ lastReadAt: at, publishedSeenAt: "2026-12-20T10:00:00Z", ...APRIL }]).line)).toEqual(["Stand laut Herausgeber: 29. April 2024 · Liste gelesen am 20. Dezember 2026"]);
    expect(notes(listDates("de", [row({ lastReadAt: at, publishedSeenAt: at }), row({})]).line)).toEqual(["Liste gelesen am 24. Dezember 2026"]);
  });
  it("nothing stated, nothing said", () => {
    for (const rows of [[], [{ publishedSeenAt: null }], [{ lastReadAt: "no time", providerUpdatedAt: "no time" }]]) expect(listDates("de", rows)).toMatchObject({ line: "" });
  });
  it("the same day of the publisher's for every entry: once under the list, beside the day we read it, and on no row", () => {
    const rows = [row(APRIL), row({ providerUpdatedAt: "2024-04-29T21:59:00Z" })];
    const dates = listDates("de", rows);
    expect(notes(dates.line)).toEqual(["Stand laut Herausgeber: 29. April 2024 · Liste gelesen am 24. Dezember 2026"]);
    expect(rows.map(dates.row)).toEqual(["", ""]);
  });
  it("different days, or an entry that states none: each entry its own, and under the list only the day we read it", () => {
    for (const other of [row(MAY), row({})]) {
      const dates = listDates("de", [row(APRIL), other]);
      expect(dates.row(row(APRIL))).toBe(" · Stand laut Herausgeber: 29. April 2024");
      expect(dates.row(other)).toBe(other["providerUpdatedAt"] === null ? "" : " · Stand laut Herausgeber: 27. Mai 2026");
      expect(notes(dates.line)).toEqual(["Liste gelesen am 24. Dezember 2026"]);
    }
  });
  it("the day VMZ Bremen's files were read, in the condition of its lorry data: every language's own form, the Berlin day", () => {
    const network = { network: "hb", covered: true, coveredFamilies: ["lorry_hb"], creditedFamilies: [], groups: [], kinds: [], odblDatabases: [], priority: [], readDates: [{ family: "lorry_hb", readAt: "2026-10-17T22:30:00Z" }], restrictions: [] };
    const r = blockRead({ data: { lorry: { networks: [network], longLorryRoads: [], longCreditedFamilies: [], note: null, odblOffer: null } }, meta: { attribution: [], generatedAt: NOW.toISOString() } });
    for (const lang of LIVE_LANGS) {
      const said = fill(BLOCKS_COPY[lang].place.lorry.hbCondition, { date: calendarDay("2026-10-18", lang) });
      expect(text(first(placeLorry(lang, r).html, "p.credit--note")!), lang).toContain(said);
    }
    expect(text(first(placeLorry("en", r).html, "p.credit--note")!)).toContain("18 October 2026");
  });
  it("says it apart from a publisher's date in every language", () => {
    for (const lang of LIVE_LANGS) {
      expect(BLOCKS_COPY[lang].place.city.readOn, lang).toContain("{t}");
      expect(BLOCKS_COPY[lang].place.city.stated, lang).toContain("{t}");
      expect(BLOCKS_COPY[lang].place.city.stated, lang).not.toBe(BLOCKS_COPY[lang].place.city.readOn);
      if (lang !== "en") expect(BLOCKS_COPY[lang].place.city.stated, lang).not.toBe(BLOCKS_COPY.en.place.city.stated);
    }
  });
});

describe("the lists on the roads card", () => {
  it.each([...LIVE_LANGS])("%s: every kind and the cameras say the day we read them", (lang) => {
    for (const a of [karlsruheContext(), hamburgContext(), frankfurtContext()]) {
      const html = roadContextHtml(lang, blockRead(a), NOW);
      const said = notes(html).filter((n) => n.includes("2026") && !n.includes("–"));
      expect(said.length).toBeGreaterThan(0);
      for (const n of said) expect(n).toBe(readOn(lang, "2026-12-23"));
    }
  });
  const cities = (kind: string, items: readonly Json[], cameras: readonly Json[] = []): Answer =>
    answer({ location: { lat: 50, lon: 8 }, kinds: items.length === 0 ? [] : [{ kind, name: null, nameLanguage: null, radiusM: 500, total: items.length, variants: null, items }], cameras: { radiusM: 500, total: cameras.length, items: cameras } }, ["city_roads"]);
  const entry = (id: string, providerUpdatedAt: string | null, own: Json = {}): Json => ({ id, sourceFamily: "city_roads", variant: null, name: `Ort ${id}`, label: `Ort ${id}`, ref: null, detail: null, facts: null, location: { lat: 50, lon: 8 }, distanceM: 90, publishedSeenAt: "2026-12-20T05:00:00Z", lastReadAt: "2026-12-24T05:00:00Z", providerUpdatedAt, ...own });
  const APRIL = "2024-04-28T22:00:00Z";
  it.each([...LIVE_LANGS])("%s: a kind of the site's own, a source's own kind and the cameras say the publisher's day, on the entry where they differ", (lang) => {
    const day = (d: string): string => stated(lang, d);
    const of = (rows: readonly Json[]): readonly string[] => [roadContextHtml(lang, blockRead(cities("loading_zone", rows)), NOW), roadContextHtml(lang, blockRead(cities("residents_parking", rows)), NOW), roadContextHtml(lang, blockRead(cities("", [], rows)), NOW)];
    for (const html of of([entry("a", APRIL), entry("b", APRIL)])) {
      expect(notes(html)).toContain(`${cap(lang, day("2024-04-29"))} · ${readOn(lang, "2026-12-24")}`);
      expect(all(html, "li").map(text).join()).not.toContain("2024");
    }
    for (const html of of([entry("a", APRIL), entry("b", "2026-05-27T09:00:00Z"), entry("c", null)])) {
      const rows = all(html, "li").map(text);
      expect(rows[0]).toContain(` · ${day("2024-04-29")}`);
      expect(rows[1]).toContain(` · ${day("2026-05-27")}`);
      expect(rows[2]).not.toContain("202");
      expect(notes(html)).toContain(readOn(lang, "2026-12-24"));
    }
  });
  it("one route's sections are one row, never newer than the oldest of them, and without a date where one states none", () => {
    const section = (id: string, at: string | null, distanceM: number): Json => entry(id, at, { name: "Radroute 1", distanceM });
    const rowOf = (...sections: readonly Json[]): string => text(first(roadContextHtml("de", blockRead(cities("cycle_route", sections)), NOW), "li")!);
    expect(rowOf(section("a", "2026-05-27T09:00:00Z", 100), section("b", APRIL, 300))).toMatch(/^Radroute 1 \(2×\) · Stand laut Herausgeber: 29\. April 2024 · 100 m/u);
    expect(rowOf(section("a", APRIL, 300), section("b", "2026-05-27T09:00:00Z", 100))).toMatch(/^Radroute 1 \(2×\) · Stand laut Herausgeber: 29\. April 2024 · 100 m/u);
    expect(rowOf(section("a", APRIL, 100), section("b", null, 300), section("c", APRIL, 400))).toMatch(/^Radroute 1 \(3×\) · 100 m/u);
  });
  it("a source's words that are its date alone are not said beside that date", () => {
    const item = { id: "p1", sourceFamily: "city_roads", variant: null, name: "Radfahrstreifen", ref: null, detail: "Stand 29.04.2024", facts: { data_of: "2024-04-29" }, location: { lat: 50, lon: 8 }, distanceM: 90, publishedSeenAt: "2026-12-24T05:00:00Z" };
    const a: Answer = answer({ location: item.location, kinds: [{ kind: "cycle_path", name: null, nameLanguage: null, radiusM: 500, total: 1, variants: null, items: [item] }], cameras: { radiusM: 500, total: 0, items: [] } }, ["city_roads"]);
    const html = roadContextHtml("de", blockRead(a), NOW);
    expect(text(first(html, "li")!)).not.toContain("Stand");
    expect(notes(html)).toContain("Stand laut Herausgeber: 29. April 2024 · Liste gelesen am 24. Dezember 2026");
  });
  it("a source's words of another date than the list's stay", () => {
    const html = roadContextHtml("de", blockRead(cities("cycle_path", [entry("a", "2026-05-27T09:00:00Z", { detail: "Stand 29.04.2024" })])), NOW);
    expect(text(first(html, "li")!)).toContain("Stand 29.04.2024");
    expect(notes(html)).toContain("Stand laut Herausgeber: 27. Mai 2026 · Liste gelesen am 24. Dezember 2026");
  });
  it.each(["0001-01-01T00:00:00Z", "9999-12-31T23:59:59Z"])("a placeholder date (%s) leaves the block whole, with the day we read it", (at) => {
    for (const html of [roadContextHtml("de", blockRead(cities("residents_parking", [entry("a", at)])), NOW), roadContextHtml("de", blockRead(cities("cycle_route", [entry("a", at), entry("a", APRIL)])), NOW)]) {
      expect(html).toContain("Ort a");
      expect(notes(html)).toContain("Liste gelesen am 24. Dezember 2026");
    }
  });
  it("a state the publisher measured keeps its own time as such", () => {
    const html = cityTrafficHtml("de", blockRead(hamburgTraffic()), NOW);
    expect(notes(html).some((n) => n.startsWith("Stand "))).toBe(true);
    expect(html).not.toContain("elesen am");
  });
});

describe("coach places and on-street bays on the parking card", () => {
  const entry = (kind: string, own: Json): Json => ({ id: kind, kind, variant: kind === "coach_parking" ? "parking" : null, name: "Musterplatz", detail: null, facts: {}, location: { lat: 50.94, lon: 6.96 }, distanceM: 200, sourceFamily: "city_bays", publishedSeenAt: "2026-12-24T05:00:00Z", kindTotal: 1, partsInside: 1, ...own });
  const page = (lang: Lang, rows: readonly Json[]): string => {
    const s = snapshotOf<{ data: unknown; meta: Json }>("listParkingOptions")!;
    const parking = blockRead({ data: [], meta: { ...s.meta, around: { osmCarParks: null, roadContext: rows, shareAlike: null }, attribution: [...(s.meta["attribution"] as Json[]), { family: "city_bays", domain: "parking", publisher: "Stadt Musterstadt", text: "Daten: Stadt Musterstadt", licence: "CC0 1.0", licenceUrl: "https://example.org/cc0", shareAlike: false, shareAlikeOffer: null, termsUrl: null, sourceUrl: null }] } });
    const reads: PlaceCardReads = { roads: null, weather: null, parking, lorry: null, charging: null, nearby: null, stops: null, speed: null };
    return renderPlaceCards(lang, reads, { label: "Köln", slug: "koeln", now: NOW });
  };
  it.each([...LIVE_LANGS])("%s: each list says the day we read it", (lang) => {
    const html = page(lang, [entry("coach_parking", {}), entry("street_parking", {})]);
    expect(notes(html).filter((n) => n === readOn(lang, "2026-12-24"))).toHaveLength(2);
  });
  it("the publisher's date where the list states it, on the entry where the entries differ", () => {
    const coach = (id: string, providerUpdatedAt: string | null): Json => entry("coach_parking", { id, name: `Platz ${id}`, providerUpdatedAt });
    expect(notes(page("de", [coach("a", "2026-05-26T22:00:00Z")]))).toContain("Stand laut Herausgeber: 27. Mai 2026 · Liste gelesen am 24. Dezember 2026");
    for (const placeholder of ["0001-01-01T00:00:00Z", "9999-12-31T23:59:59Z"]) {
      const card = page("de", [coach("a", placeholder)]);
      expect(card).toContain("Platz a");
      expect(notes(card)).toContain("Liste gelesen am 24. Dezember 2026");
    }
    const html = page("de", [coach("a", "2026-05-26T22:00:00Z"), coach("b", null)]);
    const rows = all(html, "li").map(text).filter((t) => t.startsWith("Platz "));
    expect(rows[0]).toContain(" · Stand laut Herausgeber: 27. Mai 2026 · 200 m");
    expect(rows[1]).not.toContain("Stand");
    expect(notes(html)).toContain("Liste gelesen am 24. Dezember 2026");
  });
});
